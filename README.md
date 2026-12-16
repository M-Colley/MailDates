<img src="public/icons/icon-80.png" alt="" width="56" align="left">

# MailDates for Outlook

[![Windows tests](https://github.com/M-Colley/MailDates/actions/workflows/ci.yml/badge.svg)](https://github.com/M-Colley/MailDates/actions/workflows/ci.yml) [![MIT licence](https://img.shields.io/badge/licence-MIT-12685d)](LICENSE)

**Turn one email into several Outlook appointments.** Check each date against its source sentence, save the events directly to a calendar, then edit them in Outlook. When you want to share the schedule, MailDates reads back the latest entries and exports a single `.ics` file.

MailDates runs a 4-bit [Qwen3 4B Instruct model](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF) on your CPU. It needs no AI subscription, API key or GPU. You control when the app reads a message and which appointments it saves.

**[Setup videos](#setup-videos)** · **[Install on Windows](#install-on-windows)** · **[Try a sample email](#try-a-sample-email)** · **[Compare local models](#local-models)** · **[Troubleshooting](#troubleshooting)**

> [!IMPORTANT]
> Calendar access requires **classic Outlook for Windows** with a configured default account. The optional button can appear in new Outlook, but the local service still needs the classic desktop application on that PC. New Outlook alone, macOS and mobile devices cannot perform the calendar writes in this version.

**Everyday use after setup** · Open a received email in Outlook. Choose **Apps → MailDates → Find dates**. The local helper starts when you sign in to Windows. You can close and reopen Outlook without running a launcher. The model loads when you request suggestions. MailDates never scans the inbox in the background.

## Setup videos

The first two videos illustrate setup. The third shows MailDates with a synthetic workshop email and simulated Outlook saves. Each video has synthetic narration and English captions. [Read all three transcripts](guide/videos/README.md).

### 1. Install on Windows (1:02)

Check your PC, download MailDates, review the certificate prompt and set up automatic startup.

https://github.com/user-attachments/assets/12b9f182-18f6-4e22-9f09-2601b5ace624

[Download the narrated MP4](https://github.com/M-Colley/MailDates/releases/download/v1.0.1/01-install.mp4) · [Transcript](guide/videos/README.md#install-on-windows) · [Captions](guide/videos/01-install.vtt)

<details>
<summary>Watch the steps here without sound</summary>

![Install on Windows step by step](guide/videos/01-install.gif)

</details>

### 2. Add the Outlook button (1:04)

Install the manifest, open the pane and learn how to turn off automatic startup.

https://github.com/user-attachments/assets/81c2c344-ed09-494b-a806-6bd6a92943aa

[Download the narrated MP4](https://github.com/M-Colley/MailDates/releases/download/v1.0.1/02-outlook.mp4) · [Transcript](guide/videos/README.md#add-the-outlook-button) · [Captions](guide/videos/02-outlook.vtt)

<details>
<summary>Watch the steps here without sound</summary>

![Add the Outlook button step by step](guide/videos/02-outlook.gif)

</details>

### 3. From email to ICS (1:15)

Review two deadlines and a workshop, save the group, change the meeting time and export the updated schedule.

https://github.com/user-attachments/assets/0134dbb5-63f8-47e0-a4a0-36a72103e7cc

[Download the narrated MP4](https://github.com/M-Colley/MailDates/releases/download/v1.0.1/03-calendar.mp4) · [Transcript](guide/videos/README.md#from-email-to-ics) · [Captions](guide/videos/03-calendar.vtt)

<details>
<summary>Watch the steps here without sound</summary>

![From email to ICS step by step](guide/videos/03-calendar.gif)

</details>

## Install on Windows

Complete the following steps once per PC and Windows user. Keep the project folder in a permanent location that only you can edit. On a managed computer, check the policy for local software, custom Outlook add-ins and certificate trust. You can also [try browser mode](#browser-mode).

| Requirement | What to check |
| --- | --- |
| Computer | Windows x64 with 16 GB RAM as the target configuration. Allow at least 4 GB of free disk space for the app and model. |
| Mailbox | Open classic Outlook once. Check that the default mailbox and the calendar you want to use are ready. |
| Runtime | Install [Node.js LTS for Windows x64](https://nodejs.org/en/download), version 24.12 or later, including npm. |
| Download | Install [Git for Windows](https://git-scm.com/downloads/win) for the recommended clone method. The initial installation needs internet access. |

### 1. Download and start setup

Open a **new PowerShell window** in a private, writable folder. Run `node --version`, `npm.cmd --version` and `git --version` to check the installation. Then run these three commands.

```powershell
git clone https://github.com/M-Colley/MailDates.git
Set-Location .\MailDates
& ".\Enable Outlook add-in.cmd"
```

If you prefer a graphical Git client, clone the repository with [GitHub Desktop](https://desktop.github.com/), open the local folder and double-click **Enable Outlook add-in.cmd**.

<details>
<summary>Download a ZIP instead</summary>

Download [MailDates for Windows x64](https://github.com/M-Colley/MailDates/releases/download/v1.0.1/MailDates-Windows-x64.zip) and extract the entire archive to a permanent private folder. Open **Enable Outlook add-in.cmd** there. Windows may retain an internet-origin mark on downloaded files. If PowerShell blocks a script, consult your administrator. A Git clone is the recommended route where permitted.

</details>

### 2. Review the local changes

If a foreground MailDates window is open, stop it with **Ctrl+C** first. Read the setup prompt. Press **Enter** to decline or type **Y** and press **Enter** to proceed. Setup performs the following actions.

1. Install the pinned dependencies and download the 2.50 GB default model from Hugging Face. The [downloader](scripts/model.mjs) checks the [pinned revision and SHA-256 digest](src/catalog.ts). Rerun setup to resume an interrupted download.
2. Build the browser and Outlook interfaces. Create a dedicated self-signed server certificate for `localhost` and trust it in your Windows user's certificate store. Review any Windows prompt. The certificate lasts five years. Keep `data/localhost.key` private.
3. Launch the helper now and create **MailDates.lnk** in your Windows Startup folder. Windows Script Host uses your installed Node.js executable to start the helper silently at future sign-ins. The shortcut points to this folder. Keep it in place.

Wait for **MailDates is running in the background**. The setup window shows the full path to `manifest.xml`. You can now close the window.

## Add the Outlook button

1. Open [Microsoft's Outlook add-in manager](https://aka.ms/olksideload) in a browser. Sign in with the same mailbox. Choose **My add-ins**, then scroll to **Custom Addins**.
2. Choose **Add a custom add-in → Add from File**. Select [manifest.xml](manifest.xml) in the local project folder. Review the Outlook prompt and confirm the installation. See [Microsoft's illustrated instructions](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/sideload-outlook-add-ins-for-testing#sideload-manually).
3. Open a received email. Choose **Apps → MailDates**. The pane loads the current message automatically. Check the subject, then choose **Find dates**. Use **Reload email** after switching messages or if Outlook is still starting.

The pane uses the Outlook item's creation date as its editable **Reference date**. If the email mentions “tomorrow” or “next Friday”, check that date before finding events. The browser's **Use Outlook selection** command reads the received date from classic Outlook.

**On future sign-ins**, open Outlook and use the button. No terminal, separate model server or manual model loading is required. The helper remains available after Outlook closes. To check it, open [the local status page](http://127.0.0.1:3442/health). Both `background` and `https` should read `true`.

### Browser mode

If you want to try the app first or your organisation blocks custom add-ins, open **Start MailDates.cmd**. This route can run without certificate trust or an automatic startup entry. If the helper is already running, the launcher opens [the browser interface](http://127.0.0.1:3442/). Otherwise it installs the dependencies and selected model on first use, then starts a foreground server. Keep that window open during use. Press **Ctrl+C** to stop it.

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

## Export an edited schedule

1. Change an appointment in Outlook and save it. For example, move the workshop start to 11:00 and its end to 12:30.
2. In MailDates, open **Saved groups** and choose the original group. If it is already open, select **Refresh**. Check the revised times.
3. Select the events to share. **Include locations** starts on and **Include event notes** starts off. Review the group name, titles and fields for personal details.
4. Click **Download ICS**. MailDates checks the current appointments again. If something changed after preview, refresh and review before exporting.

The file is a [snapshot](https://support.microsoft.com/en-us/outlook/import-or-subscribe-to-a-calendar-in-outlook-com-or-outlook-on-the-web). Distribute a fresh copy after further edits. The app does not publish a calendar subscription or change sharing permissions.

**What gets exported?** MailDates follows appointments tagged with this group in the original calendar. It omits unrelated items, deleted or moved events, private items, recurring series and meetings with recipients. Calendar entries created outside MailDates have no group tag. Export preserves stable identifiers across edits and converts timed events to UTC. All-day entries keep their calendar dates.

## Local models

**Qwen3 4B Instruct 2507** is the default. The optional [Nanbeige4.3-3B](https://huggingface.co/Nanbeige/Nanbeige4.3-3B-GGUF) also runs locally. Both use Q4_K_M weights on the CPU. Each installation downloads one model unless you explicitly change it.

We tested six synthetic messages with 17 dated passages on a 32 GB Windows laptop. Median processing time per message was 22 seconds with Qwen3 and 41 seconds with Nanbeige. Both retained a person's name in one title. Nanbeige preserved both “first thing” instructions. Read the [examples, timings and limitations](guide/models/README.md) before interpreting these results. Always check titles and private information before sharing.

<details>
<summary>Choose Nanbeige or switch back to Qwen3</summary>

Stop the foreground launcher or run **Disable automatic startup.cmd** and keep the certificate. In the MailDates folder run one of these commands. Allow 2.80 GB of extra storage for Nanbeige. The other model stays on disk.

```powershell
node scripts/model.mjs nanbeige
```

To switch back, run `node scripts/model.mjs qwen`. The selection changes after verification. Run **Enable Outlook add-in.cmd** again for background use or **Start MailDates.cmd** for browser mode. The mailbox keeps its installed manifest.

</details>

## Date interpretation and limits

- The English parser uses UK day/month order and the message date. Check inferred years, relative dates and date changes. All wall-clock times use the computer's local zone. Convert foreign times before saving. Ambiguous or missing clock times around daylight saving changes require correction.
- A month without a specific day uses the first day as a provisional marker. A scoring week appears as one seven-day period. A multi-day supervision period appears as one all-day range. All-day entries default to free.
- The parser identifies date candidates. The selected model proposes editable titles from headings and short extracts. The model cannot invoke calendar actions. Check vague phrases and suggested titles against the email. The review can flag a superseded date for inspection.
- Process up to 40 suggestions at a time. Split a long message into sections if needed. MailDates reads message text. It skips attachments and text inside images.
- The local bridge checks the message group, calendar, title and start time to skip exact retries. A different message, modified pasted text or another calendar can produce duplicates. A revised email does not automatically overwrite an existing appointment.

## Privacy and local storage

| Component | Access and data |
| --- | --- |
| Outlook pane | [ReadItem](https://learn.microsoft.com/en-us/office/dev/add-ins/outlook/understanding-outlook-add-in-permissions) gives the pane access to the current email. It loads Office.js from Microsoft's CDN. |
| Local extraction | [chrono-node](https://github.com/wanasit/chrono) handles dates. [node-llama-cpp](https://node-llama-cpp.withcat.ai/) runs the selected model on the CPU, one request at a time with an 8,192-token context. No message goes to a cloud AI service. |
| Outlook bridge | A separate Windows PowerShell process uses the default classic Outlook profile. It can read the selected message, list calendars, create calendars and appointments, and fetch tagged events. It uses RemoteSigned for that process. It leaves the persistent script policy unchanged. Outlook syncs saved items with the mailbox provider as usual. |
| Local index | `data/groups.json` stores group names, account addresses, calendar names and IDs, counts, timestamps and hashed message IDs. The index excludes email bodies. A group name can contain the original subject. |
| ICS download | The selected fields go into a file on your computer. You choose how to share it. |

The service listens on IPv4 loopback. It checks the browser origin, host, request header and content type. A local program could still call the service with your Outlook rights. Use a trusted PC and a private local folder. Automatic startup keeps the helper running for the Windows session. Use **Disable automatic startup.cmd** to stop it. Share the repository link or an exported ICS file. The working folder can contain private data.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The launcher cannot find Node or npm | Use the x64 LTS installer, keep npm selected, and reopen PowerShell. Run `node --version` and `npm.cmd --version`. |
| The model transfer stopped | Check free space and internet access to Hugging Face. Restart the launcher. If verification fails, move the named invalid file aside and relaunch. |
| No browser tab opens | Check the launcher for errors. Open [the local page](http://127.0.0.1:3442/) manually. If port 3442 is occupied, check for another running copy. |
| MailDates cannot find the selected email | Select one received email in the default account in classic Outlook. In new Outlook, use the pane or paste the message. |
| The calendar connection fails | Open classic Outlook and confirm the default mailbox. Verify that the account in the pane matches. Check whether your organisation permits local PowerShell scripts. |
| Outlook is still loading | Choose **Reload email** once Outlook is ready. A delayed connection preserves any text you typed. Choosing **Reload email** replaces the form with the open message. |
| The pane is blank or missing | Check [helper status](http://127.0.0.1:3442/health), [the HTTPS pane](https://localhost:3443/taskpane.html), certificate trust, the mailbox and the add-in policy. Use the browser while you investigate. |
| Automatic startup stopped working | Check that **MailDates** is enabled in Windows Startup apps, Node.js and the project folder have stayed in place, and your organisation permits Windows Script Host. Run setup again to repair the helper or renew an expiring certificate. |
| A save failed partway through | Check Outlook for saved entries before retrying. Reuse the same group, calendar and unchanged event details to reduce duplicates. |
| The pane does not download the ICS | Open **Saved groups** in the local browser interface. The browser and the pane share the same index. |

## Update or remove MailDates

For an update, close any foreground launcher or run **Disable automatic startup.cmd** and keep the certificate. In a clean Git checkout, run `git pull --ff-only`. Run **Enable Outlook add-in.cmd** again to refresh dependencies and restart automatic startup. Keep the same folder to retain the model and group index. The upgrade from 1.0.0 to 1.0.1 keeps the same mailbox button and permissions. Close and reopen the pane to load the update.

To uninstall, remove MailDates in Outlook's add-in manager. Run **Disable automatic startup.cmd** in the original project folder. Choose **Y** when asked to remove the trusted certificate. This stops the helper, removes the Startup shortcut and removes this installation's certificate and key. Back up any group information you need before deleting the local folder. Saved Outlook appointments remain in place.

## Development and verification

From the repository root, run the following commands in PowerShell.

```powershell
npm.cmd ci --omit=optional --ignore-scripts
npm.cmd run build
npm.cmd run check
npm.cmd test
```

The [Windows workflow](.github/workflows/ci.yml) tests Node 24 and 26, checks manifest resources and exercises the UI in Edge with a simulated mailbox. The optional checks below also load the CPU model and inspect a configured classic Outlook profile. The Outlook smoke test creates unsaved appointment objects. The write tests use a simulated mailbox. Startup tests launch a temporary shortcut. HTTPS tests use a temporary certificate and leave the Windows trust store unchanged.

```powershell
npm.cmd run model
$env:MAILDATES_TEST_MODEL = "1"
$env:MAILDATES_TEST_OUTLOOK = "1"
$env:MAILDATES_BROWSER = "msedge"
npm.cmd test
```

**Test scope.** The local extraction process peaked at about 5.3 GiB on a 32 GB Windows PC. A 16 GB system is the design target. That hardware configuration and a live tenant installation of the Office pane still need independent testing. The included test fixtures use synthetic messages.

MailDates source and tests are available under the [MIT licence](LICENSE). The [default model weights](https://huggingface.co/unsloth/Qwen3-4B-Instruct-2507-GGUF), [Nanbeige weights](https://huggingface.co/Nanbeige/Nanbeige4.3-3B) and third-party packages retain their respective licences.
