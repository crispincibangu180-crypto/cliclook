import { collection, addDoc, doc, updateDoc, setDoc, arrayUnion, serverTimestamp } from 'firebase/firestore';
import { db } from './firebaseConfig';
export const sendMessage = async (chatId: string, senderId: string, content: string, type: 'text' | 'sticker') => {
  await addDoc(collection(db, 'chats', chatId, 'messages'), { senderId, content, type, timestamp: serverTimestamp() });
};
export const followUser = async (currentUserId: string, targetUserId: string) => {
  await updateDoc(doc(db, 'users', currentUserId), { following: arrayUnion(targetUserId) });
  await updateDoc(doc(db, 'users', targetUserId), { followers: arrayUnion(currentUserId) });
};
export const sendFriendRequest = async (fromUserId: string, toUserId: string) => {
  await setDoc(doc(db, 'friendRequests', `${fromUserId}_${toUserId}`), { from: fromUserId, to: toUserId, status: 'pending', createdAt: serverTimestamp() });
};