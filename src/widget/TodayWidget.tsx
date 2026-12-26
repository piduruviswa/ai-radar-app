import { HStack, ProgressView, Spacer, Text, VStack } from '@expo/ui/swift-ui';
import { containerBackground, font, foregroundStyle, tint, widgetURL } from '@expo/ui/swift-ui/modifiers';
import { createWidget, type WidgetEnvironment } from 'expo-widgets';

export type TodayWidgetProps = {
  dateLabel: string; // "Sun, Dec 14"
  lead: string;      // today's lead headline (public news)
  read: number;
  total: number;
  line: string;      // one line about the day's reading
};

const TodayWidget = (p: TodayWidgetProps, env: WidgetEnvironment) => {
  'widget';
  const dark = env.colorScheme === 'dark';
  const bg = dark ? '#121314' : '#f5f5f3';
  const ink = dark ? '#f1f1ef' : '#16171a';
  const muted = dark ? '#a3a6ad' : '#5d6068';
  const red = dark ? '#6fd08f' : '#1f7a3e'; // progress uses the success green
  const progress = p.total > 0 ? Math.min(1, p.read / p.total) : 0;
  const count = p.total > 0 ? (p.read >= p.total ? 'All read' : `${p.read} of ${p.total} read`) : 'Waiting for today';

  if (env.widgetFamily === 'accessoryRectangular') {
    return (
      <VStack alignment="leading" modifiers={[widgetURL('airadar://today'), containerBackground('clear', 'widget')]}>
        <Text modifiers={[font({ weight: 'bold', size: 14 })]}>AI Radar · {count}</Text>
        <Text modifiers={[font({ size: 13 })]}>{p.lead}</Text>
      </VStack>
    );
  }
  if (env.widgetFamily === 'accessoryInline') {
    return <Text modifiers={[widgetURL('airadar://today')]}>AI Radar · {count}</Text>;
  }

  const mast = (
    <HStack spacing={6}>
      <Text modifiers={[font({ weight: 'bold', size: 15 }), foregroundStyle(ink)]}>AI Radar</Text>
      <Spacer />
      <Text modifiers={[font({ size: 11 }), foregroundStyle(muted)]}>{p.dateLabel}</Text>
    </HStack>
  );

  if (env.widgetFamily === 'systemSmall') {
    return (
      <VStack alignment="leading" spacing={4} modifiers={[widgetURL('airadar://today'), containerBackground(bg, 'widget')]}>
        <Text modifiers={[font({ weight: 'bold', size: 15 }), foregroundStyle(ink)]}>AI Radar</Text>
        <Text modifiers={[font({ size: 11 }), foregroundStyle(muted)]}>{p.dateLabel}</Text>
        <Spacer />
        <HStack alignment="firstTextBaseline" spacing={2}>
          <Text modifiers={[font({ weight: 'semibold', size: 40 }), foregroundStyle(ink)]}>{p.read}</Text>
          <Text modifiers={[font({ size: 18 }), foregroundStyle(muted)]}>/ {p.total}</Text>
        </HStack>
        <Text modifiers={[font({ size: 12 }), foregroundStyle(muted)]}>{p.total > 0 && p.read >= p.total ? 'All read' : 'stories read'}</Text>
        <ProgressView value={progress} modifiers={[tint(red)]} />
      </VStack>
    );
  }

  return (
    <VStack alignment="leading" spacing={6} modifiers={[widgetURL('airadar://today'), containerBackground(bg, 'widget')]}>
      {mast}
      <Text modifiers={[font({ weight: 'semibold', size: 16 }), foregroundStyle(ink)]}>{p.lead}</Text>
      <Spacer />
      <HStack spacing={8}>
        <ProgressView value={progress} modifiers={[tint(red)]} />
        <Text modifiers={[font({ weight: 'semibold', size: 12 }), foregroundStyle(muted)]}>{count}</Text>
      </HStack>
    </VStack>
  );
};

export default createWidget<TodayWidgetProps>('TodayRadar', TodayWidget, {
  dateLabel: '', lead: 'Open the app to load today’s briefing.', read: 0, total: 0, line: 'Ready when you are.',
});
