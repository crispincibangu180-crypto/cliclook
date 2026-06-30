import createAgoraRtcEngine, { ChannelProfileType, ClientRoleType, IRtcEngine } from 'react-native-agora';
import { AGORA_CONFIG } from '../config/apiKeys';
let rtcEngine: IRtcEngine;
export const initAgoraConference = async (channelId: string, isHost: boolean) => {
  rtcEngine = createAgoraRtcEngine(); rtcEngine.initialize({ appId: AGORA_CONFIG.appId });
  rtcEngine.setChannelProfile(ChannelProfileType.ChannelProfileLiveBroadcasting);
  rtcEngine.setClientRole(isHost ? ClientRoleType.ClientRoleBroadcaster : ClientRoleType.ClientRoleAudience);
  rtcEngine.enableVideo(); rtcEngine.startPreview();
  rtcEngine.joinChannel("", channelId, 0, {}); return rtcEngine;
};
export const leaveAgoraConference = () => { if (rtcEngine) rtcEngine.leaveChannel(); };