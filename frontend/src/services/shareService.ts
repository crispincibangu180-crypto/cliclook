import Share from 'react-native-share';
export const shareProject = async (projectId: string, title: string) => {
  const shareOptions = { title, message: `Découvrez le projet ClickLook : ${title}`, url: `https://clicklook.org/projects/${projectId}`, failOnCancel: false };
  try { await Share.open(shareOptions); } catch (e) { console.log('failed'); }
};