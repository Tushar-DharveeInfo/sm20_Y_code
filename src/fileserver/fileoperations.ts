/*
 * Upload/download helpers for plain-text files (.svg, .txt, .csv) stored on the
 * LAN file server share (\\svr-file1\General Share).
 *
 * Browsers cannot talk SMB directly, so these functions call the sm20-fileserver-bridge
 * HTTP relay (see ../../../sm20-fileserver-bridge) instead. The bridge holds the actual
 * share credentials; only its (non-sensitive) base URL is read from app config here.
 */

const ALLOWED_EXTENSIONS = ["svg", "txt", "csv"] as const;
type AllowedExtension = (typeof ALLOWED_EXTENSIONS)[number];

const DEFAULT_FILESERVER_API_URL = "http://localhost:6470";

/* Reads the bridge base URL from window.APP_CONFIG (populated from public/config.js). */
const getFileServerApiUrl = (): string => {
    const cfg = (window as Window & { APP_CONFIG?: Record<string, unknown> }).APP_CONFIG;
    const configuredUrl = cfg?.FILESERVER_API_URL;
    const baseUrl = (typeof configuredUrl === "string" && configuredUrl.trim())
        ? configuredUrl.trim()
        : DEFAULT_FILESERVER_API_URL;

    return baseUrl.replace(/\/+$/, "");
};

const getExtension = (fileName: string): string => {
    const trimmed = fileName.trim();
    const dotIndex = trimmed.lastIndexOf(".");
    return dotIndex === -1 ? "" : trimmed.slice(dotIndex + 1).toLowerCase();
};

/* Throws if fileName is not a plain .svg/.txt/.csv name (no folders, no ".."). */
const assertValidFileName = (fileName: string): void => {
    const trimmed = fileName?.trim();
    if (!trimmed) {
        throw new Error("fileName is required.");
    }
    if (trimmed.includes("/") || trimmed.includes("\\") || trimmed.includes("..")) {
        throw new Error(`fileName must be a plain file name without folders: "${fileName}"`);
    }
    const extension = getExtension(trimmed);
    if (!ALLOWED_EXTENSIONS.includes(extension as AllowedExtension)) {
        throw new Error(`fileName must end in one of .${ALLOWED_EXTENSIONS.join(", .")}: "${fileName}"`);
    }
};

interface IDownloadFileResponse {
    fileName: string;
    content: string;
}

interface IUploadFileResponse {
    fileName: string;
    bytesWritten: number;
}

interface IFileServerErrorResponse {
    error?: string;
}

const parseErrorMessage = async (response: Response, fallback: string): Promise<string> => {
    try {
        const body = (await response.json()) as IFileServerErrorResponse;
        return body?.error ?? fallback;
    } catch {
        return fallback;
    }
};

/*
 * Downloads a single .svg, .txt or .csv file from the file server and returns its
 * content as a plain string.
 *
 * Example: const svgMarkup = await downloadFile("diagram.svg");
 */
const downloadFile = async (fileName: string): Promise<string> => {
    assertValidFileName(fileName);

    const url = `${getFileServerApiUrl()}/api/files/download?fileName=${encodeURIComponent(fileName.trim())}`;
    const response = await fetch(url, { method: "GET" });

    if (!response.ok) {
        const message = await parseErrorMessage(response, `Failed to download "${fileName}" (HTTP ${response.status}).`);
        throw new Error(message);
    }

    const data = (await response.json()) as IDownloadFileResponse;
    return data.content;
};

/*
 * Uploads a single .svg, .txt or .csv file (given as a plain string) to the file
 * server, creating or overwriting it.
 *
 * Example: await uploadFile("diagram.svg", "<svg>...</svg>");
 */
const uploadFile = async (fileName: string, content: string): Promise<IUploadFileResponse> => {
    assertValidFileName(fileName);
    if (typeof content !== "string") {
        throw new Error("content must be a string.");
    }

    const url = `${getFileServerApiUrl()}/api/files/upload`;
    const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: fileName.trim(), content }),
    });

    if (!response.ok) {
        const message = await parseErrorMessage(response, `Failed to upload "${fileName}" (HTTP ${response.status}).`);
        throw new Error(message);
    }

    return (await response.json()) as IUploadFileResponse;
};

export { downloadFile, uploadFile, getFileServerApiUrl };
export type { IDownloadFileResponse, IUploadFileResponse };
