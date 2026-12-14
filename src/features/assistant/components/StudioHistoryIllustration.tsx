import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

/** Original vector drawing of an empty creative workspace. */
export function StudioHistoryIllustration() {
  return (
    <Svg width={220} height={164} viewBox="0 0 220 164" fill="none" accessible={false}>
      <Ellipse cx={110} cy={145} rx={78} ry={7} fill="#F0F3F9" />
      <Circle cx={110} cy={78} r={62} fill="#F5F8FF" />
      <Circle cx={30} cy={59} r={3} fill="#C9DAFF" />
      <Circle cx={191} cy={112} r={4} fill="#E0E9FA" />
      <Path d="M179 28v10m-5-5h10M39 115v8m-4-4h8" stroke="#B5CAF3" strokeWidth={2} strokeLinecap="round" />
      <G rotation={-10} origin="79,80">
        <Rect x={43} y={35} width={72} height={92} rx={4} fill="#EAF0FC" stroke="#BED0EE" strokeWidth={1.5} />
        <Rect x={53} y={47} width={51} height={41} rx={2} fill="#FFF" />
        <Circle cx={90} cy={58} r={5} fill="#C1D5FF" />
        <Path d="m54 82 15-18 12 13 9-9 13 14" fill="#DBE7FF" />
        <Path d="M54 101h39m-39 8h27" stroke="#B6C8E8" strokeWidth={3} strokeLinecap="round" />
      </G>
      <G rotation={8} origin="142,86">
        <Rect x={113} y={42} width={64} height={85} rx={4} fill="#FFF" stroke="#C6D5ED" strokeWidth={1.5} />
        <Path d="M125 57h26m-26 7h37" stroke="#D5E0F2" strokeWidth={3} strokeLinecap="round" />
        <Rect x={125} y={89} width={8} height={23} rx={1} fill="#DCE7FF" />
        <Rect x={139} y={79} width={8} height={33} rx={1} fill="#AFC9FF" />
        <Rect x={153} y={70} width={8} height={42} rx={1} fill="#739FF4" />
      </G>
      <Path d="M43 109h41l10 10h82v18a6 6 0 0 1-6 6H49a6 6 0 0 1-6-6v-28Z" fill="#E3ECFC" stroke="#B9CFEE" strokeWidth={1.5} />
      <Path d="M39 119h54l9 7h77l-8 17H48l-9-24Z" fill="#F0F5FF" stroke="#B9CFEE" strokeWidth={1.5} strokeLinejoin="round" />
      <Path d="M100 134h21" stroke="#AEC6ED" strokeWidth={3} strokeLinecap="round" />
      <Path d="m182 60 2.8 7.2L192 70l-7.2 2.8L182 80l-2.8-7.2L172 70l7.2-2.8L182 60Z" fill="#7CA6F5" />
    </Svg>
  );
}
