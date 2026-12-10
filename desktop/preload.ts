import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('sheikhDesktop', {
  isElectron: true,
  platform: process.platform,
  appVersion: '4.9.0',
  openExternal: (url: string) => ipcRenderer.invoke('sheikh:open-external', url),
  openCompanionHud: () => ipcRenderer.invoke('sheikh:agent-open-hud'),
  getAgentStatus: () => ipcRenderer.invoke('sheikh:agent-status'),
  pairLaptop: (input: { serverUrl: string; code: string; deviceName?: string }) =>
    ipcRenderer.invoke('sheikh:agent-pair', input),
  disconnectLaptop: () => ipcRenderer.invoke('sheikh:agent-disconnect'),
  pickAuthorizedFolder: () => ipcRenderer.invoke('sheikh:agent-pick-folder'),
  removeFolder: (folderPath: string) => ipcRenderer.invoke('sheikh:agent-remove-folder', folderPath),
  updatePermissions: (patch: Record<string, boolean>) =>
    ipcRenderer.invoke('sheikh:agent-update-permissions', patch),
  onAgentStatus: (cb: (status: unknown) => void) => {
    const handler = (_evt: Electron.IpcRendererEvent, status: unknown) => cb(status);
    ipcRenderer.on('sheikh:agent-status-event', handler);
    return () => ipcRenderer.removeListener('sheikh:agent-status-event', handler);
  },
});
