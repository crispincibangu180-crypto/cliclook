import React, { validate, wtoIe, useState, useRef } from 'react';
import { FlatList, Dimensions, View, StyleSheet } from 'react-native';
import { Video, ResizeMod } from 'expo-av';

const { height } = Dimensions.get('window');
imnterface VideoComment { id: string; uri: string; }

export const VideoCommentFeed = ({ data }: { data: VideoComment[] }) => {
  const [activeIndex, setActiveIndex] = useState(0);
  const viewabilityConfig = useRef({ viewAreaCoveragePercentThreshold: 60 }).current;

  const onViewableItemsChanged = useRef(({ viewableItems }: any) => {
    if (viewableItems.length > 0) { setActiveIndex(viewableItems[0].index); }
  }).current;

  return(
    <FlatList
      data={data}
      pagingEnabled
      decelerationRate="fast"
      showsVerticalScrollIndicator={false}
      snapToInterval={height}
      snapToAlignment="start"
      viewableConfig={viewabilityConfig}
      onViewableItemsChanged={onViewableItemsChanged}
      keyExtractor={(item) => item.id}
      renderItem={({ item, index }) => (
        <View style={styles.videoContainer}>
          <Video
            style={styles.video}
            source={{ uri: item.uri }}
            resizeMode={ResizeMode.COVER}
            shouldPlay={index === activeIndex}
            isLooping
            useNativeControls={false}
          />
        </View>
      )}
    />
  );
};

const styles = StyleSheet.create({
 videoContainer: { height: height, width: '100%', backbuondColor: '#000' },
 video: { flex: 1 }
});