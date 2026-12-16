<img src="public/icons/icon-80.png" alt="" width="56" align="left">

# MailDates for Outlook

[![Windows tests](https://github.com/M-Colley/MailDates/actions/workflows/ci.yml/badge.svg)](https://github.com/M-Colley/MailDates/actions/workflows/ci.yml) [![MIT licence](https://img.shields.io/badge/licence-MIT-12685d)](LICENSE)

**Turn one email into several Outlook appointments.** Check each date against its source sentence, save the events directly to a calendar, then edit them in Outlook. When you want to share the schedule, MailDates reads back the latest entries and exports a single `.ics` file.

MailDates runs a 4-bit [Qwen3 4B Instruct model](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) on your CPU. It needs no AI subscription, API key or GPU. You control when the app reads a message and which appointments it saves.

**[Install on Windows](#install-on-windows)** · **[Try a sample email](#try-a-sample-email)** · **[Add the Outlook button](#add-the-outlook-button)** · **[Export an edited schedule](#export-an-edited-schedule)** · **[Troubleshooting](#troubleshooting)**

> [!IMPORTANT]
> Calendar access requires **classic Outlook for Windows** with a configured default account. The optional button can appear in new Outlook, but the local service still needs the classic desktop application on that PC. New Outlook alone, macOS and mobile devices cannot perform the calendar writes in this version.

## Install on Windows

The first step gets the browser interface running. It uses the same local model, Outlook connection and saved groups as the optional Outlook pane. You can test it without installing a certificate or registering an add-in.

| Requirement | What to check |
| --- | --- |
| Computer | Windows x64 with 16 GB RAM as the target configuration. Allow at least 4 GB of free disk space for the app and model. |
| Mailbox | Open classic Outlook once. Check that the default mailbox and the calendar you want to use are ready. |
| Runtime | Install [Node.js LTS for Windows x64](https://nodejs.org/en/download), version 24.12 or later, including npm. |
| Download | Install [Git for Windows](https://git-scm.com/downloads/win) for the recommended clone method. The initial installation needs internet access. |

### 1. Get the app

Open a **new PowerShell window** in a private, writable folder. Run `node --version`, `npm.cmd --version` and `git --version` to check the installation. Then copy these three lines.

```powershell
git clone https://github.com/M-Colley/MailDates.git
Set-Location .\MailDates
& ".\Start MailDates.cmd"
```

If you prefer a graphical Git client, clone this repository with [GitHub Desktop](https://desktop.github.com/), open the local folder and double-click **Start MailDates.cmd**.

<details>
<summary>Download a ZIP instead</summary>

Choose **Code → Download ZIP** on GitHub or use the [source ZIP](https://github.com/M-Colley/MailDates/archive/refs/heads/main.zip). Extract the entire archive to a private, writable folder. Open **Start MailDates.cmd** in the extracted folder. Windows may retain an internet-origin mark on downloaded scripts. If PowerShell blocks the Outlook connection, check the script policy with your administrator. A Git clone is the recommended installation route where permitted.

</details>

### 2. Let the launcher finish

On the first run, the launcher installs the pinned CPU dependencies and downloads **2.50 GB** of model weights from Hugging Face. The [download script](scripts/model.mjs) pins the model revision and checks its SHA-256 digest. If the transfer stops, relaunch to resume. The model stays in `models/qwen3-4b.gguf`.

Look for **MailDates is running** in the launcher. The browser should open [http://127.0.0.1:3442/](http://127.0.0.1:3442/). This address refers to the computer running MailDates. Keep the launcher window open. Press **Ctrl+C** in that window when you finish.

For later sessions, double-click **Start MailDates.cmd**. Keep the same project folder so the app can find its model and saved groups.

## Try a sample email

Use this example to check the app before working with a real message. You can stop after **Find dates** to try extraction without writing to Outlook.

Set **Subject** to `Design workshop 2027` and **Received** to 16 December 2026. Paste the following text in **Message**.

```text
Please register by 12:00 on 8 February.
Send workshop slides by 17:00 on 11 February.

The design workshop takes place on 12 February from 10:00 to 11:30.
Location: Studio 3
```

Select **Find dates**. Expect three suggestions in local time. The model may phrase the titles differently.

| Date in 2027 | Expected entry | Availability |
| --- | --- | --- |
| 8 February, 12:00 | Registration deadline | Free |
| 11 February, 17:00 | Slide submission deadline | Free |
| 12 February, 10:00 to 11:30 | Design workshop in Studio 3 | Busy |

For a real email, select one received message in classic Outlook and choose **Use Outlook selection**, or paste its subject and body. Check the received date when a message mentions relative dates.

### Review and save

1. Open a row to see the source extract. Check the title, start, end, room, provisional status and availability. Add your own notes if needed. Choose **Done**.
2. Clear the checkbox beside anything you want to skip. Use **Add date** to enter a missing item. A deadline uses the same start and end time. For all-day ranges, enter the last included day.
3. Give the group a name you are comfortable sharing. The name becomes the calendar title in the ICS file.
4. Choose the destination. MailDates defaults to the primary calendar for a new group. You can choose an eligible calendar under the default account or create a separate one. Existing calendar permissions apply.
5. Choose **Add to Outlook** to write appointments. MailDates sends no invitations and sets no reminders. The sample will create real appointments if you save it.

<details>
<summary>See the review screen and event editor</summary>

<img src="guide/review.png" width="320" alt="Review with provisional dates and a choice of Outlook calendar"> <img src="guide/details.png" width="320" alt="An expanded row with its email excerpt, dates and availability">

</details>

## Add the Outlook button

Use this optional setup to load the open message inside Outlook. The browser route remains available if your organisation restricts custom add-ins.

1. Stop the launcher with **Ctrl+C**. In the project folder, open **Enable Outlook add-in.cmd**.
2. Read the trust prompt. The pane uses HTTPS on this PC. Microsoft's development tool can install a development root certificate in your Windows user trust store. This affects other apps using that store. It may replace an invalid development certificate shared with other Office projects. Press **Enter** to decline. Type **Y** only if you understand and are permitted to accept that change.
3. After setup succeeds, reopen **Start MailDates.cmd**. Look for `https://localhost:3443/taskpane.html` in the launcher and leave it running.
4. Open [Microsoft's Outlook add-in manager](https://aka.ms/olksideload) in a browser. Sign in with the same mailbox. Choose **My add-ins**, then scroll to **Custom Addins**.
5. Choose **Add a custom add-in → Add from File**. Select [manifest.xml](manifest.xml) in the local project folder. Review the Outlook prompt and confirm the installation. Microsoft provides [illustrated instructions](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/sideload-outlook-add-ins-for-testing#sideload-manually).
6. Open a received email. Look under **Apps** for **MailDates** and choose **Find dates**. Check the subject in the pane. Use **Reload email** after switching messages.

The launcher uses Microsoft's shared Office development certificates in `%USERPROFILE%\.office-addin-dev-certs`. A newly generated certificate lasts 30 days. Reopen **Enable Outlook add-in.cmd** to renew it. Keep the private key on the computer that generated it.

## Export an edited schedule

1. Change an appointment in Outlook and save it. For example, move the workshop start to 11:00 and its end to 12:30.
2. In MailDates, open **Saved groups** and choose the original group. If it is already open, select **Refresh**. Check the revised times.
3. Select the events to share. **Include locations** starts on and **Include event notes** starts off. Review the group name, titles and fields for personal details.
4. Click **Download ICS**. MailDates checks the current appointments again. If something changed after preview, refresh and review before exporting.

The file is a [snapshot](https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web). Distribute a fresh copy after further edits. The app does not publish a calendar subscription or change sharing permissions.

**What gets exported?** MailDates follows appointments tagged with this group in the original calendar. It omits unrelated items, deleted or moved events, private items, recurring series and meetings with recipients. Calendar entries created outside MailDates have no group tag. Export preserves stable identifiers across edits and converts timed events to UTC. All-day entries keep their calendar dates.

## Date interpretation and limits

- The English parser uses UK day/month order and the message date. Check inferred years, relative dates and date changes. All wall-clock times use the computer's local zone. Convert foreign times before saving. Ambiguous or missing clock times around daylight saving changes require correction.
- A month without a specific day uses the first day as a provisional marker. A scoring week appears as one seven-day period. A multi-day supervision period appears as one all-day range. All-day entries default to free.
- The parser identifies date candidates. Qwen proposes editable titles from headings and short extracts. The model cannot invoke calendar actions. Check vague phrases and suggested titles against the email. The review can flag a superseded date for inspection.
- Process up to 40 suggestions at a time. Split a long message into sections if needed. MailDates reads message text. It skips attachments and text inside images.
- The local bridge checks the message group, calendar, title and start time to skip exact retries. A different message, modified pasted text or another calendar can produce duplicates. A revised email does not automatically overwrite an existing appointment.

## Privacy and local storage

| Component | Access and data |
| --- | --- |
| Outlook pane | [ReadItem](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/understanding-outlook-add-in-permissions) gives the pane access to the current email. It loads Office.js from Microsoft's CDN. |
| Local extraction | [chrono-node](https://github.com/wanasit/chrono) handles dates. [node-llama-cpp](https://node-llama-cpp.withcat.ai/) runs Qwen3 4B Instruct 2507 Q4_K_M on the CPU, one request at a time with an 8,192-token context. No message goes to a cloud AI service. |
| Outlook bridge | A separate Windows PowerShell process uses the default classic Outlook profile. It can read the selected message, list calendars, create calendars and appointments, and fetch tagged events. It uses RemoteSigned for that process. It leaves the persistent script policy unchanged. Outlook syncs saved items with the mailbox provider as usual. |
| Local index | `data/groups.json` stores group names, account addresses, calendar names and IDs, counts, timestamps and hashed message IDs. The index excludes email bodies. A group name can contain the original subject. |
| ICS download | The selected fields go into a file on your computer. You choose how to share it. |

The service listens on IPv4 loopback. It checks the browser origin, host, request header and content type. A local program could still call the service with your Outlook rights. Use a trusted PC, keep the working directory private and stop the service after use. Share the repository link or an exported ICS file. The working folder can contain private data.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The launcher cannot find Node or npm | Use the x64 LTS installer, keep npm selected, and reopen PowerShell. Run `node --version` and `npm.cmd --version`. |
| The model transfer stopped | Check free space and internet access to Hugging Face. Restart the launcher. If verification fails, move the named invalid file aside and relaunch. |
| No browser tab opens | Check the launcher for errors. Open [the local page](http://127.0.0.1:3442/) manually. If port 3442 is occupied, check for another running copy. |
| MailDates cannot find the selected email | Select one received email in the default account in classic Outlook. In new Outlook, use the pane or paste the message. |
| The calendar connection fails | Open classic Outlook and confirm the default mailbox. Verify that the account in the pane matches. Check whether your organisation permits local PowerShell scripts. |
| The pane is blank or missing | Check the launcher, the HTTPS address, the certificate, the account and the add-in policy. Use the browser while you investigate. |
| A save failed partway through | Check Outlook for saved entries before retrying. Reuse the same group, calendar and unchanged event details to reduce duplicates. |
| The pane does not download the ICS | Open **Saved groups** in the local browser interface. The browser and the pane share the same index. |

## Update or remove MailDates

Stop the launcher before updating. In a clean Git checkout, run `git pull --ff-only`, then reopen **Start MailDates.cmd**. Keep the same folder to retain the model and group index.

To uninstall, remove MailDates in Outlook's add-in manager and stop the launcher. If you enabled the certificate and no other Office project depends on it, run `npx.cmd --no-install office-addin-dev-certs uninstall` from this folder to remove the shared development certificate. Back up any group information you need before removing the local folder. Removing the app leaves saved Outlook appointments in place.

## Development and verification

From the repository root, run the following commands in PowerShell.

```powershell
npm.cmd ci --omit=optional --ignore-scripts
npm.cmd run build
npm.cmd run check
npm.cmd test
```

The [Windows workflow](.github/workflows/ci.yml) tests Node 24 and 26, checks manifest resources and exercises the UI in Edge with a simulated mailbox. The optional checks below also load the CPU model and inspect a configured classic Outlook profile. The Outlook smoke test creates unsaved appointment objects. The write tests use a simulated mailbox.

```powershell
npm.cmd run model
$env:MAILDATES_TEST_MODEL = "1"
$env:MAILDATES_TEST_OUTLOOK = "1"
$env:MAILDATES_BROWSER = "msedge"
npm.cmd test
```

**Test scope.** The local extraction process peaked at about 5.3 GiB on a 32 GB Windows PC. A 16 GB system is the design target. That hardware configuration and a live tenant installation of the Office pane still need independent testing. The included test fixtures use synthetic messages.

MailDates source and tests are available under the [MIT licence](LICENSE). The [model weights](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) and third-party packages retain their respective licences.
