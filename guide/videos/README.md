# MailDates video transcripts

The first two videos illustrate the setup steps. The third uses a sample email in MailDates and simulates Outlook saves. Kokoro provides the synthetic narration. Each MP4 includes English captions. Separate WebVTT files appear below.

## Install on Windows

[English captions](01-install.vtt)

### 0:00 Check your PC

MailDates runs on sixty-four bit Windows. Open classic Outlook first, and check that your mailbox and calendar are working.

### 0:08 Install Node.js

Install the current long term support version of Node.js, including npm. Open a new PowerShell window and check both versions.

### 0:17 Get MailDates

Install Git for Windows if needed. Open PowerShell in a private folder. Run the three commands in the README to download MailDates and begin setup.

[Copy the setup commands](../../README.md#install-on-windows)

### 0:27 Review the request

Read the prompt. If your organisation permits both changes and you agree, type Y and press Enter. You can decline and use the browser instead.

The prompt asks to trust a certificate for localhost and start MailDates at Windows sign-in. The certificate lasts five years.

### 0:36 Wait for the model

Let setup finish downloading and checking the model. If the download stops, run Enable Outlook add-in again to resume.

### 0:44 Confirm local trust

If Windows asks for confirmation, check the certificate for localhost. Once you approve, setup starts the helper and registers it for future sign-ins.

### 0:53 Locate the manifest

Find the manifest XML file in the project folder. In the next video, you will add it to Outlook once. You can close the setup window.

## Add the Outlook button

[English captions](02-outlook.vtt)

### 0:00 Add the button once

After the Windows setup, add the MailDates button to your mailbox. This lets you open the app next to a received email.

### 0:07 Open My add-ins

Open the Microsoft link shown here. Use the same mailbox. Choose My add-ins, then scroll to Custom Addins. If the option is missing, check with your administrator.

[Open the Outlook add-in manager](https://aka.ms/olksideload)

### 0:18 Select the manifest

Choose Add a custom add-in, then Add from File. Select the manifest XML file in the project folder and review the prompt.

### 0:26 Open an email

From now on, just open classic Outlook. Select a received message, then open Apps and choose MailDates. Choose Find dates when you are ready.

### 0:35 Check the message

Check the subject and date in the pane. If you switch to another email, select Reload email to check that you have the right message.

### 0:43 Browser option

If your organisation blocks custom add-ins, open the local browser address. If you skipped automatic startup, double click Start MailDates and leave the launcher running.

[Open the local browser interface](http://127.0.0.1:3442/)

### 0:53 Manage startup

To turn off automatic startup and stop the helper, run Disable automatic startup. You can also remove the certificate. The next video shows how to save and share dates.

## From email to ICS

[English captions](03-calendar.vtt)

### 0:00 Choose one email

Here is a workshop example with simulated calendar saves. Select a message in classic Outlook or paste the text into MailDates.

### 0:08 Find the dates

Check the received date. MailDates uses it to interpret relative dates. Select Find dates to process the message on this computer.

### 0:17 Check the suggestions

Review the two deadlines and the workshop. Clear any checkbox to skip that suggestion. Open the first row to compare it with the email.

### 0:25 Edit a deadline

Rename this deadline. Matching start and end times mark a single instant. The deadline stays free on your calendar. Select Done.

### 0:33 Save to Outlook

Give this group a name you can share. Check the destination calendar, then select Add to Outlook. This creates appointments without inviting anyone.

### 0:42 Make changes later

The appointments are saved. Suppose the workshop moves from ten to eleven. Edit and save that appointment in Outlook, then open Saved groups in MailDates.

### 0:52 Reopen the group

Select Design workshop 2027. MailDates reads the saved appointments from the original calendar.

### 0:59 Verify the new time

If the group is already open, select Refresh. Check the revised start time. The workshop now starts at eleven.

### 1:06 Download your ICS

Review the events and locations. Notes are off by default. Choose Download ICS to save a copy. Export again if the schedule changes.
