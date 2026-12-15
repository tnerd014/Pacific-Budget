// Makes this file a module so `declare global` correctly augments Window
export {};

declare global {
  interface Window {
    electronAPI?: {
      isElectron: true;
      minimize: () => Promise<void>;
      minimizeToTray: () => Promise<void>;
      maximize: () => Promise<void>;
      close: () => Promise<void>;
      isMaximized: () => Promise<boolean>;
      getAppVersion: () => Promise<string>;
      getPlatform: () => Promise<string>;
      setTheme: (theme: 'light' | 'dark' | 'system') => void;
      readData: (key: string) => Promise<string | null>;
      writeData: (key: string, value: string) => Promise<void>;
      deleteData: (key: string) => Promise<void>;
      googleSignIn: (clientId: string) => Promise<{ accessToken: string; refreshToken: string | null; expiresIn: number }>;
      googleRefreshToken: (clientId: string, refreshToken: string) => Promise<{ accessToken: string; expiresIn: number }>;
      secureReadString: (key: string) => Promise<string | null>;
      secureWriteString: (key: string, value: string) => Promise<void>;
      secureDeleteString: (key: string) => Promise<void>;
      onMaximizeChange: (cb: (isMaximized: boolean) => void) => () => void;
      onDeepLink: (cb: (url: string) => void) => () => void;
      checkForUpdates: () => Promise<{ updateInfo?: any; error?: string }>;
      restartAndInstall: () => Promise<void>;
      onUpdateAvailable: (cb: (info: any) => void) => () => void;
      onUpdateProgress: (cb: (progress: any) => void) => () => void;
      onUpdateDownloaded: (cb: (info: any) => void) => () => void;
      onUpdateError: (cb: (err: string) => void) => () => void;
    };
  }
}
