import { google, type drive_v3 } from "googleapis";
import { createReadStream, createWriteStream } from "node:fs";
import { basename, resolve } from "node:path";

const DRIVE_SCOPES = ["https://www.googleapis.com/auth/drive"];

/**
 * Creates an authenticated Google Drive v3 client using either a Service Account
 * (GOOGLE_APPLICATION_CREDENTIALS) or OAuth2 credentials
 * (GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN).
 */
export function getDriveClient(): drive_v3.Drive {
  const keyFile = process.env.GOOGLE_APPLICATION_CREDENTIALS;
  if (keyFile) {
    const auth = new google.auth.GoogleAuth({
      keyFile: resolve(keyFile),
      scopes: DRIVE_SCOPES,
    });
    return google.drive({ version: "v3", auth });
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const refreshToken = process.env.GOOGLE_REFRESH_TOKEN;

  if (clientId && clientSecret && refreshToken) {
    const oauth2 = new google.auth.OAuth2(clientId, clientSecret);
    oauth2.setCredentials({ refresh_token: refreshToken });
    return google.drive({ version: "v3", auth: oauth2 });
  }

  throw new Error(
    "Google Drive credentials not configured. Set GOOGLE_APPLICATION_CREDENTIALS (Service Account JSON path) or GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, and GOOGLE_REFRESH_TOKEN in env."
  );
}

/**
 * Lists files in Google Drive matching an optional search query.
 */
export async function listDriveFiles(query?: string, pageSize = 20) {
  const drive = getDriveClient();
  const res = await drive.files.list({
    q: query || "trashed = false",
    pageSize,
    fields: "files(id, name, mimeType, size, modifiedTime)",
  });
  return res.data.files ?? [];
}

/**
 * Downloads a file from Google Drive by fileId to a local path.
 */
export async function downloadDriveFile(fileId: string, savePath: string): Promise<string> {
  const drive = getDriveClient();
  const targetPath = resolve(savePath);
  const res = await drive.files.get(
    { fileId, alt: "media" },
    { responseType: "stream" }
  );

  await new Promise<void>((resolvePromise, rejectPromise) => {
    const dest = createWriteStream(targetPath);
    res.data.on("error", rejectPromise);
    dest.on("finish", () => resolvePromise());
    dest.on("error", rejectPromise);
    res.data.pipe(dest);
  });

  return targetPath;
}

/**
 * Uploads a local file to Google Drive (optionally into a specific folderId).
 */
export async function uploadDriveFile(
  filePath: string,
  folderId?: string,
  fileName?: string
) {
  const drive = getDriveClient();
  const resolvedPath = resolve(filePath);
  const name = fileName || basename(resolvedPath);

  const res = await drive.files.create({
    requestBody: {
      name,
      parents: folderId ? [folderId] : undefined,
    },
    media: {
      body: createReadStream(resolvedPath),
    },
    fields: "id, name, webViewLink",
  });

  return res.data;
}
