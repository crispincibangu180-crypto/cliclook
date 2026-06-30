import * as WebBrowser from 'expo-web-browser';
export const openDocument = async (documentUrl: string) => {
  const targetUrl = documentUrl.endsWith('.pdf') ? documentUrl : `https://docs.google.com/gview?embedded=true&iurl=${encodeURIComponent(documentUrl)}`;
  try { await WebBrowser.openBrowserAsync(targetUrl, { readerMode: false, enableBarCollapsing: true }); } catch (e) { console.error(e); }
};