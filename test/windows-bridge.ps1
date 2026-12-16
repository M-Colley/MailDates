# Unit tests run against a minimal in-memory Outlook object model.
# The explicit smoke test uses the real client but never saves an item.
param([switch]$Smoke)
. (Join-Path $PSScriptRoot '..\src\windows\outlook.ps1')

function Assert-Equal($Actual, $Expected) {
    if ($Actual -cne $Expected) { throw "Expected '$Expected', received '$Actual'." }
}

$request = [pscustomobject]@{
    source = 'b' * 64
    account = 'someone@example.org'
    action = 'save'
    newCalendar = 'Review'
    events = @(
        @{
            title = 'PhD nominations'
            start = '2027-01-25T09:00'
            end = '2027-01-25T09:00'
            location = ''
            notes = 'Provisional'
            busy = $false
            tentative = $true
            allDay = $false
        },
        @{
            title = 'Scoring week'
            start = '2027-01-25'
            end = '2027-02-01'
            location = ''
            notes = ''
            busy = $false
            tentative = $false
            allDay = $true
        },
        @{
            title = 'Office hours ' + [char]0x00E9
            start = '2027-06-01T13:30'
            end = '2027-06-01T14:00'
            location = 'Room 42'
            notes = 'First line' + [char]10 + 'Another line'
            busy = $true
            tentative = $false
            allDay = $false
        }
    )
}

if ($Smoke) {
    $mailbox = Get-ClassicMailbox
    $empty = @(Get-LinkedAppointments $mailbox.Primary $request.source)
    Assert-Equal $empty.Count 0
    foreach ($draft in $request.events) {
        $plan = ConvertTo-AppointmentPlan $draft
        $item = New-LocalAppointment $mailbox.Primary $plan $request.source
        try {
            Assert-Equal $item.Saved $false
            Assert-Equal $item.PropertyAccessor.GetProperty($sourceTag) $request.source
            Assert-Equal $item.PropertyAccessor.GetProperty($keyTag) $plan.Key
            $actual = ConvertFrom-LocalAppointment $item
            foreach ($key in $draft.Keys) { Assert-Equal $actual[$key] $draft[$key] }
            Assert-Equal ([bool]$actual.uid) $true
        } finally {
            $item.Close(1) # olDiscard
        }
    }
    return
}

function New-FakeCalendar([string]$Name) {
    $items = [pscustomobject]@{ Records = @() }
    $folder = [pscustomobject]@{
        EntryID = [guid]::NewGuid().ToString('N')
        StoreID = 'store'
        Name = $Name
        DefaultItemType = 1
        Items = $items
        Parent = $fake.Primary
    }
    $items | Add-Member -MemberType NoteProperty -Name Parent -Value $folder
    $items | Add-Member ScriptMethod Add {
        param($ClassName)
        Assert-Equal $ClassName 'IPM.Appointment'
        $properties = [pscustomobject]@{ Entries = @{} }
        $properties | Add-Member ScriptMethod SetProperty { param($Name, $Value) $this.Entries[$Name] = $Value }
        $properties | Add-Member ScriptMethod GetProperty { param($Name) $this.Entries[$Name] }
        $appointment = [pscustomobject]@{
            PropertyAccessor = $properties
            Class = 26
            Parent = $this.Parent
            Subject = ''
            Start = $null
            End = $null
            Location = ''
            Body = ''
            AllDayEvent = $false
            BusyStatus = 2
            IsRecurring = $false
            MeetingStatus = 0
            Recipients = @()
            Sensitivity = 0
            ReminderSet = $true
            EntryID = [guid]::NewGuid().ToString('N')
            GlobalAppointmentID = [guid]::NewGuid().ToString('N')
            Saved = $false
        }
        $appointment | Add-Member ScriptMethod Save {
            $this.Saved = $true
            $this.Parent.Items.Records += $this
        }
        return $appointment
    }
    $items | Add-Member ScriptMethod Restrict {
        param($Filter)
        $prefix = '@SQL="' + $sourceTag + '" = '''
        if (!$Filter.StartsWith($prefix) -or !$Filter.EndsWith("'")) { throw 'Invalid restriction' }
        $source = $Filter.Substring($prefix.Length, 64)
        $this.Records | Where-Object { $_.PropertyAccessor.GetProperty($sourceTag) -ceq $source }
    }
    return $folder
}

$fake = @{ Session = [pscustomobject]@{}; Account = $request.account; Primary = $null }
$fake.Primary = New-FakeCalendar 'Calendar'
$fake.Primary | Add-Member NoteProperty Folders ([pscustomobject]@{ Children = @() })
$fake.Primary.Folders | Add-Member ScriptMethod Add {
    param($Name, $Type)
    Assert-Equal $Type 9
    $folder = New-FakeCalendar $Name
    $this.Children += $folder
    return $folder
}
$fake.Session | Add-Member ScriptMethod GetItemFromID {
    param($EntryId, $Store)
    Assert-Equal $Store 'store'
    foreach ($folder in (Get-LocalCalendars $fake)) {
        $folder.Items.Records | Where-Object { $_.EntryID -eq $EntryId }
    }
}
function Get-ClassicMailbox { return $fake }
function Get-LocalCalendars($Mailbox) { $Mailbox.Primary; $Mailbox.Primary.Folders.Children }

$first = Invoke-MailDates $request
Assert-Equal $first.skipped 0
Assert-Equal $first.events.Count 3
Assert-Equal $fake.Primary.Items.Records.Count 0
$calendar = $fake.Primary.Folders.Children[0]
$before = $calendar.Items.Records[0]
$before.Subject = 'Nominations extended'
$before.Start = $before.Start.AddDays(1)
$before.End = $before.End.AddDays(1)
$again = Invoke-MailDates $request
Assert-Equal $again.skipped 3
Assert-Equal $fake.Primary.Folders.Children.Count 1
Assert-Equal $calendar.Items.Records.Count 3

$request.newCalendar = $null
$request | Add-Member NoteProperty calendarId $calendar.EntryID
$request.source = 'a' * 64
$separate = Invoke-MailDates $request
Assert-Equal $separate.events.Count 3
Assert-Equal $calendar.Items.Records.Count 6

$request.source = 'b' * 64
$request.action = 'read'
$calendar.Items.Records[1].Sensitivity = 2
$calendar.Items.Records[2].MeetingStatus = 1
$snapshot = Invoke-MailDates $request
Assert-Equal $snapshot.events.Count 1
Assert-Equal $snapshot.events[0].title 'Nominations extended'
Assert-Equal $snapshot.events[0].start '2027-01-26T09:00'
Assert-Equal $snapshot.events[0].uid $before.GlobalAppointmentID

$request.account = 'other@example.org'
try {
    Invoke-MailDates $request
    throw 'Unexpected account accepted'
} catch {
    if ($_.Exception.Message -notlike 'MailDates: The selected account*') { throw }
}
