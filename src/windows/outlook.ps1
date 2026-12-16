# Windows PowerShell 5.1. The caller supplies one JSON object over stdin.
# No request content is part of the command line or a PowerShell expression.
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'

# A private property set keeps metadata off the appointment body and out of ICS.
$propertySet = 'http://schemas.microsoft.com/mapi/string/{0a6a4fc2-5b02-48d0-bbc4-6abaf3ea9cc8}/'
$sourceTag = $propertySet + 'MailDatesSource'
$keyTag = $propertySet + 'MailDatesKey'
$provisionalTag = $propertySet + 'MailDatesProvisional'
$invariant = [Globalization.CultureInfo]::InvariantCulture

function Stop-MailDates([string]$Reason) {
    throw ('MailDates: ' + $Reason)
}

function Get-ClassicMailbox {
    if (!$env:USERPROFILE -or ![type]::GetTypeFromProgID('Outlook.Application') -or
        !(Get-ChildItem 'HKCU:\Software\Microsoft\Office\16.0\Outlook\Profiles' -ErrorAction SilentlyContinue)) {
        Stop-MailDates 'Open classic Outlook for Windows and configure a default account first.'
    }
    $app = New-Object -ComObject Outlook.Application
    $session = $app.GetNamespace('MAPI')
    $primary = $session.GetDefaultFolder(9) # olFolderCalendar
    $accounts = @($session.Accounts | Where-Object {
        $_.DeliveryStore.StoreID -eq $primary.StoreID -and $_.SmtpAddress
    })
    if ($accounts.Count -ne 1) {
        Stop-MailDates 'The default calendar needs one matching Outlook email account.'
    }
    return @{
        Outlook = $app
        Session = $session
        Primary = $primary
        Account = $accounts[0].SmtpAddress.Trim().ToLowerInvariant()
    }
}

function Get-SelectedMail($Mailbox) {
    $active = $Mailbox.Outlook.ActiveWindow()
    if ($active -and $active.Class -eq 35) { # olInspector
        $mail = $active.CurrentItem
    } elseif ($active -and $active.Class -eq 34 -and $active.Selection.Count -eq 1) { # olExplorer
        $mail = $active.Selection.Item(1)
    }
    if (!$mail -or $mail.Class -ne 43 -or $mail.Sent -ne $true) {
        Stop-MailDates 'Select one received email in classic Outlook and try again.'
    }
    if ($mail.Parent.StoreID -ne $Mailbox.Primary.StoreID) {
        Stop-MailDates 'Choose an email from the default Outlook account.'
    }
    $messageId = $null
    try {
        $messageId = $mail.PropertyAccessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/0x1035001F')
    } catch {
        # Some locally imported emails have no Internet Message-ID.
        $messageId = $mail.EntryID
    }
    if (!$messageId) { Stop-MailDates 'Open a saved email with a message identifier.' }
    return @{
        subject = [string]$mail.Subject
        body = [string]$mail.Body
        received = $mail.ReceivedTime.ToString('yyyy-MM-dd', $invariant)
        messageId = [string]$messageId
        account = $Mailbox.Account
    }
}

function Get-LocalCalendars($Mailbox) {
    $primary = $Mailbox.Primary
    $primary
    foreach ($folder in $primary.Folders) {
        if ($folder.DefaultItemType -ne 1 -or $folder.StoreID -ne $primary.StoreID) { continue }
        try {
            $accessor = $folder.PropertyAccessor
            $class = $accessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/0x3613001F')
            $rights = $accessor.GetProperty('http://schemas.microsoft.com/mapi/proptag/0x0FF40003')
            if ($class -ne 'IPF.Appointment' -or !($rights -band 0x10)) { continue }
            # Exclude imported subscriptions and incoming sharing bindings.
            $bindings = $folder.GetTable("[MessageClass] = 'IPM.Sharing.Binding.In'", 1)
            if ($bindings.GetRowCount() -eq 0) { $folder }
        } catch {
            # Skip folders whose access cannot be established.
            continue
        }
    }
}

function Read-EventDate($Value, [bool]$AllDay) {
    $format = if ($AllDay) { 'yyyy-MM-dd' } else { 'yyyy-MM-ddTHH:mm' }
    $date = [datetime]::MinValue
    if ($Value -isnot [string] -or
        ![datetime]::TryParseExact($Value, $format, $invariant, [Globalization.DateTimeStyles]::None, [ref]$date) -or
        $date.Year -lt 1601 -or $date.Year -gt 4500) {
        Stop-MailDates 'Check the event dates and times.'
    }
    if (!$AllDay -and ([TimeZoneInfo]::Local.IsInvalidTime($date) -or [TimeZoneInfo]::Local.IsAmbiguousTime($date))) {
        Stop-MailDates 'Choose a unique local time outside the clock change.'
    }
    return $date
}

function Get-DraftKey([string]$Title, [string]$Start) {
    $digest = [Security.Cryptography.SHA256]::Create()
    try {
        $identity = $Start + '/' + ($Title.Trim().ToUpperInvariant() -replace '\s+', ' ')
        $bytes = [Text.Encoding]::UTF8.GetBytes($identity)
        return [BitConverter]::ToString($digest.ComputeHash($bytes)).Replace('-', '')
    } finally {
        $digest.Dispose()
    }
}

function ConvertTo-AppointmentPlan($Draft) {
    if ($Draft.title -isnot [string] -or !$Draft.title.Trim() -or $Draft.title.Length -gt 255 -or
        $Draft.location -isnot [string] -or $Draft.location.Length -gt 255 -or
        $Draft.notes -isnot [string] -or $Draft.notes.Length -gt 12000 -or
        ($Draft.title + $Draft.location) -match '\p{Cc}' -or
        $Draft.notes -match '[\x00-\x08\x0B\x0C\x0E-\x1F]' -or
        $Draft.allDay -isnot [bool] -or $Draft.tentative -isnot [bool] -or $Draft.busy -isnot [bool]) {
        Stop-MailDates 'Check the appointment title, location, notes and availability.'
    }
    $start = Read-EventDate $Draft.start $Draft.allDay
    $end = Read-EventDate $Draft.end $Draft.allDay
    if ($end -lt $start -or ($Draft.allDay -and $end -eq $start)) {
        Stop-MailDates 'Check the end of each event. All-day events need an exclusive end date.'
    }
    return @{
        Draft = $Draft
        Start = $start
        End = $end
        Key = Get-DraftKey $Draft.title $Draft.start
    }
}

function New-LocalAppointment($Calendar, $Plan, [string]$Source) {
    $draft = $Plan.Draft
    $appointment = $Calendar.Items.Add('IPM.Appointment')
    $appointment.Subject = $draft.title.Trim()
    $appointment.Location = $draft.location.Trim()
    $appointment.Body = $draft.notes -replace '\r?\n', [Environment]::NewLine
    $appointment.Start = $Plan.Start
    $appointment.End = $Plan.End
    $appointment.AllDayEvent = $draft.allDay
    $availability = if (!$draft.busy) { 0 } elseif ($draft.tentative) { 1 } else { 2 }
    $appointment.BusyStatus = $availability
    $appointment.ReminderSet = $false
    $properties = $appointment.PropertyAccessor
    $properties.SetProperty($sourceTag, $Source)
    $properties.SetProperty($keyTag, $Plan.Key)
    $properties.SetProperty($provisionalTag, [string][int]$draft.tentative)
    if ($appointment.Parent.EntryID -ne $Calendar.EntryID -or $appointment.Recipients.Count -ne 0 -or
        $appointment.MeetingStatus -ne 0 -or $appointment.IsRecurring -or
        $appointment.Start -ne $Plan.Start -or $appointment.End -ne $Plan.End -or
        $appointment.AllDayEvent -ne $draft.allDay -or $appointment.BusyStatus -ne $availability) {
        Stop-MailDates 'Outlook changed this appointment unexpectedly. Check the calendar before retrying.'
    }
    return $appointment
}

function ConvertFrom-LocalAppointment($Appointment) {
    $allDay = [bool]$Appointment.AllDayEvent
    $format = if ($allDay) { 'yyyy-MM-dd' } else { 'yyyy-MM-ddTHH:mm' }
    $provisional = $Appointment.PropertyAccessor.GetProperty($provisionalTag) -eq '1'
    # Stable JSON property order lets the server detect edits across processes.
    return [ordered]@{
        uid = [string]$Appointment.GlobalAppointmentID
        title = [string]$Appointment.Subject
        start = $Appointment.Start.ToString($format, $invariant)
        end = $Appointment.End.ToString($format, $invariant)
        allDay = $allDay
        location = [string]$Appointment.Location
        notes = ([string]$Appointment.Body -replace '[ \t]*\r?\n', [string][char]10).TrimEnd()
        tentative = $Appointment.BusyStatus -eq 1 -or ($Appointment.BusyStatus -eq 0 -and $provisional)
        busy = $Appointment.BusyStatus -ne 0
    }
}

function Get-LinkedAppointments($Calendar, [string]$Source) {
    # Source has already passed a strict hexadecimal check. Filtering keeps
    # unrelated messages and appointments out of the returned data.
    $filter = '@SQL="' + $sourceTag + '" = ''' + $Source + ''''
    $found = $Calendar.Items.Restrict($filter)
    foreach ($item in $found) {
        if ($item.Class -eq 26 -and $item.Parent.EntryID -eq $Calendar.EntryID -and
            $item.PropertyAccessor.GetProperty($sourceTag) -ceq $Source) {
            $item
        }
    }
}

function Invoke-LocalBatch($Mailbox, $Folders, $Request, $Plans) {
    $source = $Request.source.ToLowerInvariant()
    if ($Request.newCalendar) {
        $name = $Request.newCalendar.Trim()
        $calendar = $Folders | Where-Object { $_.Name -eq $name } | Select-Object -First 1
        if ($calendar) {
            if ($calendar.EntryID -eq $Mailbox.Primary.EntryID -or
                @(Get-LinkedAppointments $calendar $source).Count -eq 0) {
                Stop-MailDates 'This calendar already exists. Select it explicitly or choose another name.'
            }
        } else {
            $calendar = $Mailbox.Primary.Folders.Add($name, 9)
            if ($calendar.StoreID -ne $Mailbox.Primary.StoreID -or
                $calendar.Parent.EntryID -ne $Mailbox.Primary.EntryID -or $calendar.DefaultItemType -ne 1) {
                Stop-MailDates 'Outlook could not verify the new calendar.'
            }
        }
    } else {
        $calendar = $Folders | Where-Object { $_.EntryID -eq $Request.calendarId } | Select-Object -First 1
    }
    if (!$calendar) { Stop-MailDates 'Choose a calendar in the default Outlook account.' }
    $known = @{}
    $events = [Collections.Generic.List[object]]::new()
    foreach ($item in (Get-LinkedAppointments $calendar $source)) {
        $known[$item.PropertyAccessor.GetProperty($keyTag)] = $true
        # Never export a linked item that became a private event, recurring
        # series, or meeting with recipients after an Outlook edit.
        if ($item.Sensitivity -ne 0 -or $item.MeetingStatus -ne 0 -or $item.IsRecurring -or
            $item.Recipients.Count -ne 0) { continue }
        $saved = ConvertFrom-LocalAppointment $item
        $known[(Get-DraftKey $saved.title $saved.start)] = $true
        $events.Add($saved)
    }
    $result = @{
        calendarId = $calendar.EntryID
        calendarName = $calendar.Name
    }
    if ($Request.action -eq 'save') {
        $result.skipped = 0
        foreach ($plan in $Plans) {
            if ($known.ContainsKey($plan.Key)) {
                $result.skipped++
                continue
            }
            $appointment = New-LocalAppointment $calendar $plan $source
            $appointment.Save()
            $saved = $Mailbox.Session.GetItemFromID($appointment.EntryID, $calendar.StoreID)
            if (!$saved.Saved -or $saved.Parent.EntryID -ne $calendar.EntryID -or
                $saved.PropertyAccessor.GetProperty($sourceTag) -cne $source) {
                Stop-MailDates 'Outlook could not verify the save. Check the calendar before retrying.'
            }
            $known[$plan.Key] = $true
            $events.Add((ConvertFrom-LocalAppointment $saved))
        }
    }
    $result.events = @($events | Sort-Object { $_.start }, { $_.title }, { $_.uid })
    return $result
}

function Invoke-MailDates($Request) {
    if ($Request.action -isnot [string] -or $Request.action -cnotin 'message', 'calendars', 'save', 'read') {
        Stop-MailDates 'Unknown Outlook action.'
    }
    $plans = @()
    if ($Request.action -in 'save', 'read') {
        if ($Request.source -isnot [string] -or $Request.source -cnotmatch '\A[a-fA-F0-9]{64}\z') {
            Stop-MailDates 'Invalid message identifier.'
        }
        if ($Request.account -isnot [string] -or !$Request.account.Trim()) {
            Stop-MailDates 'Choose the default Outlook account.'
        }
        if ($Request.action -eq 'save' -and $Request.newCalendar) {
            if ($Request.calendarId -or $Request.newCalendar -isnot [string] -or
                !$Request.newCalendar.Trim() -or $Request.newCalendar.Length -gt 100 -or
                $Request.newCalendar -match '[\p{Cc}\\/:*?"<>|]') {
                Stop-MailDates 'Choose a valid new calendar name.'
            }
        } elseif ($Request.newCalendar -or $Request.calendarId -isnot [string] -or
            $Request.calendarId -cnotmatch '\A[a-fA-F0-9]{8,2048}\z') {
            Stop-MailDates 'Choose a valid calendar.'
        }
        if ($Request.action -eq 'save') {
            if ($Request.events -isnot [array] -or $Request.events.Count -lt 1 -or $Request.events.Count -gt 100) {
                Stop-MailDates 'Select between 1 and 100 events.'
            }
            # Validate every event before creating a calendar or saving appointments.
            $plans = @(foreach ($draft in $Request.events) { ConvertTo-AppointmentPlan $draft })
        }
    }
    $mailbox = Get-ClassicMailbox
    if ($Request.account -and ($Request.account -isnot [string] -or $Request.account -ne $mailbox.Account)) {
        Stop-MailDates 'The selected account differs from the default classic Outlook mailbox.'
    }
    if ($Request.action -eq 'message') { return Get-SelectedMail $mailbox }
    $folders = @(Get-LocalCalendars $mailbox)
    if ($Request.action -eq 'calendars') {
        $calendars = @(foreach ($folder in $folders) {
            @{
                id = $folder.EntryID
                name = $folder.Name
                isDefault = $folder.EntryID -eq $mailbox.Primary.EntryID
            }
        })
        return @{ account = $mailbox.Account; calendars = $calendars }
    }
    return Invoke-LocalBatch $mailbox $folders $Request $plans
}

if ($MyInvocation.InvocationName -ne '.') {
    $utf8 = [Text.UTF8Encoding]::new($false)
    [Console]::InputEncoding = $utf8
    [Console]::OutputEncoding = $utf8
    try {
        $request = [Console]::In.ReadToEnd() | ConvertFrom-Json
        $result = Invoke-MailDates $request
        [Console]::WriteLine(($result | ConvertTo-Json -Depth 6 -Compress))
    } catch {
        # Hide raw COM errors. They can contain the active user's message or paths.
        $reason = 'Classic Outlook could not complete the request. Check the profile and calendar before retrying.'
        if ($_.Exception.Message.StartsWith('MailDates: ')) {
            $reason = $_.Exception.Message.Substring(11)
        }
        [Console]::WriteLine((@{ error = $reason } | ConvertTo-Json -Compress))
        exit 1
    }
}
