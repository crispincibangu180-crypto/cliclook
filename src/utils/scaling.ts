import { Dimensions } from 'react-native';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

const baseWidth = 375;
const baseHeight = 812;

export const scale = (size: number): number => (SCREEN_WIDTH / baseWidth) * size;
export const verticalScale = (size: number): number => (SCREEN_HEIGHT / baseHeight) * size;
export const moderateScale = (size: number, factor: number = 0.5): number => {
  return size + (scale(size) - size) * factor;
};
