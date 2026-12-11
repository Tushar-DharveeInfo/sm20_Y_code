// src/api/fileServerApi.ts - API service layer for sm20-fileserver-bridge
import { createAxiosInterceptor } from '@n20a/libaxios';

// sm20-fileserver-bridge is a separate service (default port 6472), not sm20expserver.
// It has no auth middleware of its own (LAN + CORS trust boundary), so no Authorization header is sent here.
const FILESERVER_BASE_URL = import.meta.env.VITE_FILESERVER_API_URL || 'http://localhost:6472';

const { axiosInterceptorForThirdPartyApis } = createAxiosInterceptor({
  getSessionId: () => null,
  getBaseApiUrl: () => FILESERVER_BASE_URL,
});

export interface FileServerHealth {
  status: string;
  share: string;
  baseFolder: string | null;
}

export interface FileServerDownloadResult {
  fileName: string;
  content: string;
}

export interface FileServerUploadResult {
  fileName: string;
  bytesWritten: number;
}

export const fileServerApi = {
  async getHealth(): Promise<FileServerHealth> {
    return (await axiosInterceptorForThirdPartyApis(
      `${FILESERVER_BASE_URL}/health`,
      undefined,
      'GET'
    )) as FileServerHealth;
  },

  async downloadFile(fileName: string): Promise<FileServerDownloadResult> {
    return (await axiosInterceptorForThirdPartyApis(
      `${FILESERVER_BASE_URL}/api/files/download?fileName=${encodeURIComponent(fileName)}`,
      undefined,
      'GET'
    )) as FileServerDownloadResult;
  },

  async uploadFile(fileName: string, content: string): Promise<FileServerUploadResult> {
    return (await axiosInterceptorForThirdPartyApis(
      `${FILESERVER_BASE_URL}/api/files/upload`,
      { fileName, content },
      'POST'
    )) as FileServerUploadResult;
  }
};

export default fileServerApi;
