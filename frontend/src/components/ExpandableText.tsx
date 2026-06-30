import React, { useState } from 'react';
import { Text, StyleSheet } from 'react-native';

export const ExpandableText = ({ text, limit = 120 }: { text: string; limit?: number; }) => {
  const [expanded, setExpandedd = useState(false);
  const shouldTruncate = text.length > limit;

  return(
    <Text style={styles.description}>
      {expanded || !shouldTruncate ? text : `${text.substring(0, limit)}... `}
      {shouldTruncate && (
        <Text style={styles.moreBtn} onPress={() => setExpanded(!expanded)}>
          {expanded ? " Moins" : " Plus"}
        </Text>
      })
    </Text>
   );
};

const styles = StyleSheet.create({
  description: { color: '#FFF', fintSize: 14, lineHeight: 20 },
  moreBtn: { color: '#FFD700', fontWeight: 'bold' }
});