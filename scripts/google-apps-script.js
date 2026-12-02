/**
 * ==============================================================================
 * SRCAA GLOBAL REVIEW OF CONTEMPORARY RESEARCH (SGRCR) - GOOGLE APPS SCRIPT
 * DUAL PIPELINE: GOOGLE SHEETS MANAGER DASHBOARD + GOOGLE DRIVE STORAGE + EMAILS
 * ==============================================================================
 *
 * Target Google Spreadsheet:
 * https://docs.google.com/spreadsheets/d/1jh-ympBWU7FixAywyGxFCdb_Uu8tI4k7aEqgMZ20saM/edit?gid=0#gid=0
 *
 * Target Google Drive Folder:
 * https://drive.google.com/drive/folders/12mlZ-dTEstAZgsGGPv6Lrb5RaI2I0lHE?usp=sharing
 *
 * Official Company Gmail: publicationsgrcr@gmail.com
 *
 * Official Live Web App URL:
 * https://script.google.com/macros/s/AKfycbx3bhKKd2j0Ry6Lg8eddJ426Ku-YOYAsvR9dFLv4M1wrhFa7Gj_cfvsOPrkMZ0vS8c/exec
 *
 * Deployment Note:
 * After updating this script in script.google.com, click:
 * Deploy -> Manage deployments -> Edit -> New version -> Deploy
 * (Execute as: Me | Who has access: Anyone)
 * ==============================================================================
 */

// 1. CONFIGURATION
var COMPANY_GMAIL = "publicationsgrcr@gmail.com";
var SPREADSHEET_ID = "1jh-ympBWU7FixAywyGxFCdb_Uu8tI4k7aEqgMZ20saM";
var SPREADSHEET_URL = "https://docs.google.com/spreadsheets/d/1jh-ympBWU7FixAywyGxFCdb_Uu8tI4k7aEqgMZ20saM/edit?gid=0#gid=0";
var DRIVE_FOLDER_ID = "12mlZ-dTEstAZgsGGPv6Lrb5RaI2I0lHE";
var DRIVE_FOLDER_URL = "https://drive.google.com/drive/folders/12mlZ-dTEstAZgsGGPv6Lrb5RaI2I0lHE?usp=sharing";
var SHEET_TAB_NAME = "Manuscript Submissions";

var COMPANY_INBOXES = [
  COMPANY_GMAIL
];

function escapeHtml(str) {
  if (str === null || str === undefined) return "";
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function sanitizeSheetCell(val) {
  var str = val === null || val === undefined ? "" : String(val);
  if (/^[=+\-@\t\r]/.test(str)) {
    return "'" + str;
  }
  return str;
}

function isValidEmail(email) {
  return typeof email === "string" && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

/**
 * Connects to the designated Google Sheet or active sheet
 */
function getOrCreateSheet() {
  var ss;
  try {
    ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  } catch (err) {
    try {
      ss = SpreadsheetApp.getActiveSpreadsheet();
    } catch (e) {
      throw new Error("Could not open spreadsheet with ID: " + SPREADSHEET_ID);
    }
  }

  var sheet = ss.getSheetByName(SHEET_TAB_NAME);
  if (!sheet) {
    var allSheets = ss.getSheets();
    if (allSheets.length > 0 && allSheets[0].getLastRow() === 0) {
      sheet = allSheets[0];
      sheet.setName(SHEET_TAB_NAME);
    } else {
      sheet = ss.insertSheet(SHEET_TAB_NAME);
    }
  }

  if (sheet.getLastRow() === 0) {
    var headers = [
      "Submission Ref ID",
      "Submission Date (IST)",
      "Author Name",
      "Author Email",
      "Affiliation / University",
      "Co-Author(s)",
      "Article Category",
      "Manuscript Title",
      "Keywords",
      "Attached File",
      "Review Status (Manager Dropdown)",
      "Assigned Reviewer",
      "Manager Notes"
    ];
    sheet.appendRow(headers);
    var headerRange = sheet.getRange(1, 1, 1, headers.length);
    headerRange.setFontWeight("bold");
    headerRange.setBackground("#781f1d");
    headerRange.setFontColor("#ffffff");
    sheet.setFrozenRows(1);
    sheet.autoResizeColumns(1, headers.length);
  }
  return sheet;
}

/**
 * Test function: run this directly in Apps Script editor to verify permissions
 */
function testDualPipeline() {
  var testData = {
    submissionId: "SGRCR-TEST-DRIVE",
    authorName: "Dr. Sample Author",
    email: COMPANY_GMAIL,
    affiliation: "SRCAA Technical Testing Lab",
    coAuthors: "Prof. Co-Author",
    articleType: "Original research article",
    title: "Test Manuscript for Google Drive Storage Pipeline",
    abstract: "Sample abstract for pipeline verification.",
    keywords: "Research, Drive, Testing",
    message: "Test manuscript submission with Google Drive upload",
    fileName: "sample_manuscript.pdf",
    fileData: {
      name: "sample_manuscript.pdf",
      type: "application/pdf",
      base64: Utilities.base64Encode("Sample PDF Document Content for SGRCR Verification")
    },
    timestamp: new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })
  };

  var fakeEvent = {
    postData: {
      contents: JSON.stringify(testData)
    }
  };

  var result = doPost(fakeEvent);
  Logger.log("Result: " + result.getContent());
}

/**
 * Web App Endpoint: handles POST requests from the website/backend
 */
function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) {
      return ContentService.createTextOutput(JSON.stringify({
        success: false,
        error: "No payload received"
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var data = JSON.parse(e.postData.contents);

    var refId = String(data.submissionId || ("SGRCR-" + new Date().getFullYear() + "-" + Math.random().toString(36).substring(2, 7).toUpperCase())).trim();
    var authorName = String(data.authorName || "Anonymous Author").trim();
    var authorEmail = String(data.email || "").trim();
    var affiliation = String(data.affiliation || "Not provided").trim();
    var coAuthors = String(data.coAuthors || "None").trim();
    var articleType = String(data.articleType || "Original research article").trim();
    var title = String(data.title || "Untitled Manuscript").trim();
    var abstractText = String(data.abstract || "").trim();
    var keywords = String(data.keywords || "").trim();
    var manuscriptLink = String(data.manuscriptLink || "").trim();
    var message = String(data.message || "").trim();
    var originalFileName = String(data.fileName || (data.fileData ? data.fileData.name : "None")).trim();
    var timestamp = String(data.submittedAt || data.timestamp || new Date().toLocaleString("en-US", { timeZone: "Asia/Kolkata" })).trim();
    var skipEmails = Boolean(data.skipEmails);

    // --------------------------------------------------------------------------
    // A. GOOGLE DRIVE UPLOAD PIPELINE
    // --------------------------------------------------------------------------
    var driveFileUrl = "";
    var driveError = "";
    var fileBlob = null;

    if (data.fileData && data.fileData.base64) {
      try {
        var cleanBase64 = String(data.fileData.base64).replace(/^data:[^;]+;base64,/, "");
        var decoded = Utilities.base64Decode(cleanBase64);
        var mimeType = data.fileData.type || "application/pdf";
        var safeFileName = "[" + refId + "] " + (originalFileName !== "None" ? originalFileName : "manuscript.pdf");
        fileBlob = Utilities.newBlob(decoded, mimeType, safeFileName);

        if (DRIVE_FOLDER_ID) {
          try {
            var driveFolder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
            var savedFile = driveFolder.createFile(fileBlob);
            savedFile.setDescription("SGRCR Manuscript " + refId + " submitted by " + authorName + " (" + authorEmail + ") on " + timestamp);
            try {
              savedFile.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
            } catch (shareErr) {
              // Ignore domain sharing restrictions
            }
            driveFileUrl = savedFile.getUrl();
          } catch (driveErr) {
            driveError = driveErr.toString();
            Logger.log("Drive folder upload warning: " + driveError);
          }
        }
      } catch (fileErr) {
        driveError = fileErr.toString();
        Logger.log("File decoding warning: " + driveError);
      }
    }

    // Prepare Attached File cell value (Clickable Hyperlink in Google Sheets if Drive/Manuscript URL exists)
    var attachedFileCellValue = sanitizeSheetCell(originalFileName);
    if (driveFileUrl) {
      attachedFileCellValue = '=HYPERLINK("' + driveFileUrl + '", "' + originalFileName.replace(/"/g, '""') + '")';
    } else if (manuscriptLink && /^https?:\/\//i.test(manuscriptLink)) {
      attachedFileCellValue = '=HYPERLINK("' + manuscriptLink.replace(/"/g, '""') + '", "External Manuscript Link")';
    }

    // --------------------------------------------------------------------------
    // B. LOG TO GOOGLE SHEETS (With Automatic Deduplication)
    // --------------------------------------------------------------------------
    var sheet = getOrCreateSheet();
    var lastRow = sheet.getLastRow();
    var isDuplicate = false;
    var existingRow = -1;

    if (lastRow > 1) {
      var allRefs = sheet.getRange(2, 1, lastRow - 1, 1).getValues();
      for (var r = 0; r < allRefs.length; r++) {
        if (allRefs[r][0] && String(allRefs[r][0]).trim() === String(refId).trim()) {
          isDuplicate = true;
          existingRow = r + 2;
          break;
        }
      }
    }

    if (isDuplicate) {
      Logger.log("Duplicate submission detected for Reference ID: " + refId + " at row " + existingRow);
      if (driveFileUrl) {
        sheet.getRange(existingRow, 10).setValue(attachedFileCellValue);
      }
      return ContentService.createTextOutput(JSON.stringify({
        success: true,
        referenceId: refId,
        duplicate: true,
        sheetRecorded: true,
        message: "Submission already recorded in Google Sheets.",
        driveFileUrl: driveFileUrl || "none",
        driveError: driveError,
        driveFolderUrl: DRIVE_FOLDER_URL,
        timestamp: timestamp
      })).setMimeType(ContentService.MimeType.JSON);
    }

    var managerNotesParts = [];
    if (abstractText) managerNotesParts.push("Abstract: " + abstractText.substring(0, 500));
    if (message) managerNotesParts.push("Cover Letter: " + message.substring(0, 500));
    if (manuscriptLink) managerNotesParts.push("Link: " + manuscriptLink);
    var managerNotes = sanitizeSheetCell(managerNotesParts.join(" | "));

    sheet.appendRow([
      sanitizeSheetCell(refId),
      sanitizeSheetCell(timestamp),
      sanitizeSheetCell(authorName),
      sanitizeSheetCell(authorEmail),
      sanitizeSheetCell(affiliation),
      sanitizeSheetCell(coAuthors),
      sanitizeSheetCell(articleType),
      sanitizeSheetCell(title),
      sanitizeSheetCell(keywords),
      attachedFileCellValue,
      "New Submission (Pending Review)",
      "Unassigned",
      managerNotes
    ]);

    // --------------------------------------------------------------------------
    // C & D. EMAILS TO BOTH SIDES (Editorial + Author)
    // --------------------------------------------------------------------------
    var companyEmailSent = false;
    var companyEmailError = "";
    var authorEmailSent = false;
    var authorEmailError = "";

    var safeAuthorName = escapeHtml(authorName);
    var safeAuthorEmail = escapeHtml(authorEmail);
    var safeAffiliation = escapeHtml(affiliation);
    var safeCoAuthors = escapeHtml(coAuthors);
    var safeTitle = escapeHtml(title);
    var safeArticleType = escapeHtml(articleType);
    var safeAbstract = escapeHtml(abstractText);
    var safeKeywords = escapeHtml(keywords);
    var safeMessage = escapeHtml(message || "None provided");
    var safeFileName = escapeHtml(originalFileName);
    var safeManuscriptLink = escapeHtml(manuscriptLink);
    var safeTimestamp = escapeHtml(timestamp);

    if (!skipEmails) {
      // C. EMAIL TO COMPANY / MANAGER (publicationsgrcr@gmail.com)
      try {
        var companySubject = "[New Submission: " + refId + "] " + title + " - " + authorName;
        var companyHtmlBody = [
          '<div style="font-family: Arial, sans-serif; max-width: 650px; margin: 0 auto; border: 1px solid #e5d8d6; border-radius: 8px; overflow: hidden;">',
          '  <div style="background: #781f1d; color: #ffffff; padding: 20px 24px;">',
          '    <h2 style="margin: 0; font-size: 20px;">SRCAA Global Review of Contemporary Research</h2>',
          '    <p style="margin: 6px 0 0; font-size: 13px; color: #fbeeed;">New Manuscript Form Submission Alert</p>',
          '  </div>',
          '  <div style="padding: 24px; color: #1f0707; line-height: 1.6;">',
          '    <div style="background: #eef7ee; border: 1px solid #c9e6ca; color: #1c521f; padding: 12px 16px; border-radius: 6px; font-weight: bold; margin-bottom: 20px;">',
          '      [NEW SUBMISSION] 1 new user has submitted a manuscript form on the portal.',
          '    </div>',
          '    <table style="width: 100%; border-collapse: collapse; margin-bottom: 20px; font-size: 14px;">',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; width: 35%; color: #781f1d;">Reference ID:</td><td style="padding: 8px; font-family: monospace; font-weight: bold;">' + escapeHtml(refId) + '</td></tr>',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Author Name:</td><td style="padding: 8px;">' + safeAuthorName + '</td></tr>',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Author Email:</td><td style="padding: 8px;"><a href="mailto:' + safeAuthorEmail + '">' + safeAuthorEmail + '</a></td></tr>',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Affiliation:</td><td style="padding: 8px;">' + safeAffiliation + '</td></tr>',
          coAuthors && coAuthors !== "None" ? ('      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Co-Authors:</td><td style="padding: 8px;">' + safeCoAuthors + '</td></tr>') : '',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Manuscript Title:</td><td style="padding: 8px; font-weight: bold;">' + safeTitle + '</td></tr>',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Category:</td><td style="padding: 8px;">' + safeArticleType + '</td></tr>',
          safeAbstract ? ('      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Abstract:</td><td style="padding: 8px;">' + safeAbstract.replace(/\n/g, '<br/>') + '</td></tr>') : '',
          safeKeywords ? ('      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Keywords:</td><td style="padding: 8px;">' + safeKeywords + '</td></tr>') : '',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Attached File:</td><td style="padding: 8px;">' + safeFileName + '</td></tr>',
          safeManuscriptLink ? ('      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Manuscript Link:</td><td style="padding: 8px;"><a href="' + safeManuscriptLink + '" target="_blank">' + safeManuscriptLink + '</a></td></tr>') : '',
          driveFileUrl ? ('      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Google Drive File:</td><td style="padding: 8px;"><a href="' + escapeHtml(driveFileUrl) + '" target="_blank" style="color: #1c521f; font-weight: bold;">Open Manuscript in Google Drive</a></td></tr>') : '',
          '      <tr style="border-bottom: 1px solid #f3eceb;"><td style="padding: 8px; font-weight: bold; color: #781f1d;">Cover Letter / Remarks:</td><td style="padding: 8px;">' + safeMessage.replace(/\n/g, '<br/>') + '</td></tr>',
          '      <tr><td style="padding: 8px; font-weight: bold; color: #781f1d;">Submission Time:</td><td style="padding: 8px;">' + safeTimestamp + ' (IST)</td></tr>',
          '    </table>',
          '    <div style="background: #faf6f5; border-left: 4px solid #781f1d; padding: 12px 16px; margin-bottom: 20px; font-size: 13px;">',
          '      <strong>Manager Dashboard Note:</strong> This submission has also been logged into your <strong>Google Sheet</strong> and uploaded to your <strong>Google Drive Folder</strong>.',
          '    </div>',
          '    <div style="text-align: center; margin: 20px 0;">',
          '      <a href="' + SPREADSHEET_URL + '" target="_blank" style="background: #1c521f; color: #ffffff; padding: 12px 22px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block; margin: 4px;">',
          '        Open Live Submission in Google Sheets',
          '      </a>',
          driveFileUrl ? ('      <a href="' + escapeHtml(driveFileUrl) + '" target="_blank" style="background: #781f1d; color: #ffffff; padding: 12px 22px; border-radius: 6px; text-decoration: none; font-weight: bold; font-size: 14px; display: inline-block; margin: 4px;">View File in Google Drive</a>') : '',
          '    </div>',
          '  </div>',
          '  <div style="background: #faf6f5; color: #781f1d; padding: 14px; text-align: center; font-size: 12px; border-top: 1px solid #ebd9d7;">',
          '    SGRCR Editorial Management System - Shakti Research Centre and Academia (SRCAA)',
          '  </div>',
          '</div>'
        ].join("");

        var companyMailOptions = {
          to: COMPANY_INBOXES.filter(Boolean).join(", "),
          subject: companySubject,
          htmlBody: companyHtmlBody
        };
        if (isValidEmail(authorEmail)) {
          companyMailOptions.replyTo = authorEmail;
        }
        if (fileBlob && fileBlob.getBytes().length <= 20 * 1024 * 1024) {
          companyMailOptions.attachments = [fileBlob];
        }

        try {
          MailApp.sendEmail(companyMailOptions);
          companyEmailSent = true;
        } catch (attachMailErr) {
          // If attachment fails (size/type limit), retry without attachment so email still delivers with Drive link
          if (companyMailOptions.attachments) {
            delete companyMailOptions.attachments;
            MailApp.sendEmail(companyMailOptions);
            companyEmailSent = true;
          } else {
            throw attachMailErr;
          }
        }
      } catch (compErr) {
        companyEmailError = compErr.toString();
        Logger.log("Company email error: " + companyEmailError);
      }

      // D. EMAIL TO AUTHOR (Confirmation Receipt)
      if (isValidEmail(authorEmail)) {
        try {
          var authorSubject = "[Receipt Confirmation: " + refId + "] Manuscript Received - SGRCR";
          var authorHtmlBody = [
            '<div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; border: 1px solid #ebd9d7; border-radius: 8px; overflow: hidden;">',
            '  <div style="background: #781f1d; color: #ffffff; padding: 20px 24px;">',
            '    <h2 style="margin: 0; font-size: 19px;">SRCAA Global Review of Contemporary Research</h2>',
            '    <p style="margin: 4px 0 0; font-size: 13px; color: #fbeeed;">Official Manuscript Submission Receipt</p>',
            '  </div>',
            '  <div style="padding: 24px; color: #1f0707; line-height: 1.6;">',
            '    <p>Dear <strong>' + safeAuthorName + '</strong>,</p>',
            '    <p>Thank you for submitting your manuscript to <strong>SRCAA Global Review of Contemporary Research (SGRCR)</strong>.</p>',
            '    <div style="background: #faf6f5; border: 1px solid #ebd9d7; border-radius: 6px; padding: 16px; margin: 16px 0;">',
            '      <p style="margin: 0 0 8px;"><strong>Official Reference ID:</strong> <span style="font-family: monospace; color: #781f1d; font-size: 15px;">' + escapeHtml(refId) + '</span></p>',
            '      <p style="margin: 0 0 8px;"><strong>Manuscript Title:</strong> ' + safeTitle + '</p>',
            '      <p style="margin: 0 0 8px;"><strong>Category:</strong> ' + safeArticleType + '</p>',
            '      <p style="margin: 0 0 8px;"><strong>Uploaded Document:</strong> ' + safeFileName + '</p>',
            '      <p style="margin: 0;"><strong>Submission Timestamp:</strong> ' + safeTimestamp + ' (IST)</p>',
            '    </div>',
            '    <p>Your manuscript has been safely queued and archived for preliminary editorial desk review (within 3-5 working days). You can use your Reference ID for any future correspondence regarding this submission.</p>',
            '    <p style="margin-top: 24px; font-size: 13px; color: #581e1d;">',
            '      Warm regards,<br/>',
            '      <strong>Editorial Secretariat</strong><br/>',
            '      SRCAA Global Review of Contemporary Research (SGRCR)<br/>',
            '      Shakti Research Centre and Academia (SRCAA)<br/>',
            '      Bommanahalli Town, Bengaluru - 560076, Karnataka, India<br/>',
            '      <a href="https://www.srcaa.co.in/" style="color: #781f1d;">www.srcaa.co.in</a>',
            '    </p>',
            '  </div>',
            '</div>'
          ].join("");

          MailApp.sendEmail({
            to: authorEmail,
            subject: authorSubject,
            htmlBody: authorHtmlBody
          });
          authorEmailSent = true;
        } catch (authErr) {
          authorEmailError = authErr.toString();
          Logger.log("Author email error: " + authorEmailError);
        }
      } else {
        authorEmailError = "Invalid or missing author email address";
      }
    }

    return ContentService.createTextOutput(JSON.stringify({
      success: true,
      referenceId: refId,
      sheetRecorded: true,
      driveFileUrl: driveFileUrl || "none",
      driveError: driveError,
      driveFolderUrl: DRIVE_FOLDER_URL,
      companyEmailSent: companyEmailSent,
      companyEmailError: companyEmailError,
      authorEmailSent: authorEmailSent,
      authorEmailError: authorEmailError,
      emailsSkipped: skipEmails,
      message: "Submission recorded in Google Sheets and processed.",
      timestamp: timestamp
    })).setMimeType(ContentService.MimeType.JSON);

  } catch (error) {
    Logger.log("Error in doPost: " + error.toString());
    return ContentService.createTextOutput(JSON.stringify({
      success: false,
      error: error.toString()
    })).setMimeType(ContentService.MimeType.JSON);
  }
}

/**
 * Health check endpoint for testing in browser
 */
function doGet(e) {
  return ContentService.createTextOutput(JSON.stringify({
    status: "ok",
    service: "SGRCR Dual Pipeline (Google Sheets + Google Drive + Email Dispatch)",
    driveFolderId: DRIVE_FOLDER_ID,
    sheetTab: SHEET_TAB_NAME,
    timestamp: new Date().toISOString()
  })).setMimeType(ContentService.MimeType.JSON);
}

function onFormSubmit(e) {
  Logger.log("onFormSubmit triggered: " + new Date().toISOString());
}
