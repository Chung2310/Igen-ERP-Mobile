import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Ellipse, G, Path, Rect } from 'react-native-svg';

type IgenEmptyStateProps = {
  message?: string;
  compact?: boolean;
};

/**
 * Minh họa SVG mờ lấy cảm hứng từ robot iGen cho trạng thái chưa có dữ liệu.
 * Hiển thị text tiếng Việt nét mỏng, không hiện mã HTTP kỹ thuật.
 */
export function IgenEmptyState({
  message = 'Chưa có dữ liệu',
  compact = false,
}: IgenEmptyStateProps) {
  const width = compact ? 114 : 140;
  const height = compact ? 84 : 103;

  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <Svg width={width} height={height} viewBox="0 0 120 88" fill="none">
        {/* Soft pastel cloud aura behind robot */}
        <Ellipse cx="60" cy="74" rx="34" ry="5.5" fill="#E3F2FD" fillOpacity={0.75} />
        <Path
          d="M27 64C19.5 64 14 58.6 14 51.6C14 45.4 18.6 40.3 24.6 39.4C26.4 29.8 34.8 22.5 45 22.5C50.2 22.5 55 24.4 58.7 27.6C62.1 24.8 66.4 23.2 71.1 23.2C81.3 23.2 89.7 31 90.6 41C97.1 42 102 47.4 102 54C102 60.6 96.6 64 90 64H27Z"
          fill="#E5F4FD"
          fillOpacity={0.78}
        />

        {/* Subtle floating sparkles */}
        <Path
          d="M24 22L25.2 25.2L28.4 26.4L25.2 27.6L24 30.8L22.8 27.6L19.6 26.4L22.8 25.2L24 22Z"
          fill="#9FD8FA"
          fillOpacity={0.7}
        />
        <Circle cx="96" cy="26" r="2.6" fill="#A9DDFB" fillOpacity={0.65} />
        <Circle cx="101" cy="34" r="1.6" fill="#BCE6FC" fillOpacity={0.65} />

        {/* Minimalist muted iGen robot silhouette */}
        {/* Tilted antenna */}
        <Path
          d="M58.8 26.5L55.6 16.8"
          stroke="#95CBEF"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
        <Circle cx="54.8" cy="14.2" r="4.2" fill="#7AC8F8" fillOpacity={0.85} />
        <Circle cx="53.6" cy="13" r="1.3" fill="#FFFFFF" fillOpacity={0.85} />
        <Path
          d="M53.5 27.5C54.9 24.5 64.1 24.5 65.5 27.5Z"
          fill="#8ACFF9"
          fillOpacity={0.85}
        />

        {/* Ear-cups */}
        <Rect x="34.5" y="36.5" width="6.5" height="15" rx="3.25" fill="#9FD6F9" fillOpacity={0.8} />
        <Rect x="79" y="36.5" width="6.5" height="15" rx="3.25" fill="#9FD6F9" fillOpacity={0.8} />

        {/* Rounded robot head */}
        <Rect
          x="39"
          y="26.5"
          width="42"
          height="33"
          rx="16"
          fill="#FFFFFF"
          fillOpacity={0.92}
          stroke="#B5DDF7"
          strokeWidth="1.6"
        />

        {/* Soft muted visor */}
        <Rect
          x="44.5"
          y="33"
          width="31"
          height="20"
          rx="9.5"
          fill="#CBE8FB"
          fillOpacity={0.78}
        />

        {/* Gentle calm eyes & soft neutral smile (empty state expression) */}
        <Circle cx="53.8" cy="42.5" r="2.2" fill="#5CB6EE" fillOpacity={0.82} />
        <Circle cx="66.2" cy="42.5" r="2.2" fill="#5CB6EE" fillOpacity={0.82} />
        <Path
          d="M56.8 47.4C58.6 48.8 61.4 48.8 63.2 47.4"
          stroke="#5CB6EE"
          strokeOpacity={0.78}
          strokeWidth="2"
          strokeLinecap="round"
          fill="none"
        />

        {/* Little floating robot hands */}
        <Ellipse cx="44" cy="63.5" rx="5.5" ry="3.2" fill="#B9E1FA" fillOpacity={0.78} />
        <Ellipse cx="76" cy="63.5" rx="5.5" ry="3.2" fill="#B9E1FA" fillOpacity={0.78} />
      </Svg>

      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

/**
 * Minh họa SVG mờ lấy cảm hứng từ mascot robot iGen kết hợp hộp thư trống
 * cho màn hình Thông báo / Hộp thư.
 */
export function IgenInboxEmptyIllustration({
  width = 176,
  height = 130,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 144 106" fill="none">
      {/* Ground shadow & soft pastel cloud backdrop */}
      <Ellipse cx="72" cy="91" rx="44" ry="6" fill="#E3F2FD" fillOpacity={0.78} />
      <Path
        d="M30 80C21.5 80 15 73.8 15 65.8C15 58.6 20.2 52.8 27 51.7C29 40.5 38.6 32 50.2 32C56.2 32 61.8 34.2 66 37.9C70 34.7 75 32.8 80.5 32.8C92.2 32.8 101.8 41.8 102.8 53.2C110.2 54.4 115.8 60.5 115.8 68C115.8 75.5 109.6 80 102 80H30Z"
        fill="#E5F4FD"
        fillOpacity={0.78}
      />

      {/* Subtle floating sparkles & dots */}
      <Path
        d="M25 28L26.3 31.4L29.7 32.7L26.3 34L25 37.4L23.7 34L20.3 32.7L23.7 31.4L25 28Z"
        fill="#9FD8FA"
        fillOpacity={0.75}
      />
      <Circle cx="115" cy="27" r="2.8" fill="#A9DDFB" fillOpacity={0.68} />
      <Circle cx="121" cy="36" r="1.7" fill="#BCE6FC" fillOpacity={0.7} />
      <Circle cx="34" cy="43" r="1.6" fill="#BCE6FC" fillOpacity={0.72} />

      {/* Tiny dotted breeze trail & mini floating paper plane from open inbox */}
      <Path
        d="M84 34C88 26 95 22 102 21"
        stroke="#A4D8F8"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeDasharray="2.5 3.5"
      />
      <Path
        d="M103 18.5L112.5 16L107.2 24.2L105.6 21.1L103 18.5Z"
        fill="#B6E1FA"
        fillOpacity={0.9}
      />
      <Path
        d="M105.6 21.1L112.5 16"
        stroke="#7AC8F8"
        strokeWidth="1"
        strokeLinecap="round"
      />

      {/* Open mailbox / inbox on the right */}
      {/* Mailbox post */}
      <Rect x="84.5" y="72" width="7" height="17" rx="3" fill="#B9E1FA" fillOpacity={0.82} />

      {/* Mailbox back body */}
      <Path
        d="M64 51C64 43.3 70.3 37 78 37H97C104.7 37 111 43.3 111 51V72C111 74.2 109.2 76 107 76H68C65.8 76 64 74.2 64 72V51Z"
        fill="#FFFFFF"
        fillOpacity={0.95}
        stroke="#B5DDF7"
        strokeWidth="1.6"
      />

      {/* Soft shading on right side of mailbox */}
      <Path
        d="M89 37.8H97C104.2 37.8 110.2 43.7 110.2 51V72C110.2 73.8 108.8 75.2 107 75.2H89V37.8Z"
        fill="#EAF6FE"
        fillOpacity={0.72}
      />

      {/* Open front arch cavity */}
      <Path
        d="M68 53C68 46.9 72.9 42 79 42C85.1 42 90 46.9 90 53V72H68V53Z"
        fill="#D3ECFC"
        fillOpacity={0.85}
      />

      {/* Open front lid resting forward */}
      <Path
        d="M66.5 72H90.5L85.5 80.5C84.8 81.6 83.6 82.3 82.3 82.3H63.8C62.2 82.3 61.3 80.5 62.2 79.1L66.5 72Z"
        fill="#FFFFFF"
        fillOpacity={0.95}
        stroke="#B5DDF7"
        strokeWidth="1.5"
      />

      {/* Small mail slot line / envelope detail inside */}
      <Path
        d="M73 59.5H85M75 64H83"
        stroke="#8ACFF9"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity={0.75}
      />

      {/* Mailbox side flag (resting calmly) */}
      <Path
        d="M103 55V45.5H111.5V50.2H105.6"
        fill="#8ACFF9"
        fillOpacity={0.88}
      />
      <Circle cx="104.3" cy="56" r="2.2" fill="#7AC8F8" />

      {/* iGen robot mascot peeking beside the mailbox on the left */}
      {/* Tilted antenna */}
      <Path
        d="M52 38L49 28.8"
        stroke="#95CBEF"
        strokeWidth="2.3"
        strokeLinecap="round"
      />
      <Circle cx="48.2" cy="26.2" r="4" fill="#7AC8F8" fillOpacity={0.88} />
      <Circle cx="47.1" cy="25.1" r="1.2" fill="#FFFFFF" fillOpacity={0.85} />
      <Path
        d="M46.8 39C48.1 36.2 56.9 36.2 58.2 39Z"
        fill="#8ACFF9"
        fillOpacity={0.88}
      />

      {/* Ear-cups */}
      <Rect x="29.5" y="47.2" width="6" height="14" rx="3" fill="#9FD6F9" fillOpacity={0.82} />
      <Rect x="70.5" y="47.2" width="6" height="14" rx="3" fill="#9FD6F9" fillOpacity={0.82} />

      {/* Rounded robot head */}
      <Rect
        x="33.5"
        y="38"
        width="39"
        height="31"
        rx="15"
        fill="#FFFFFF"
        fillOpacity={0.96}
        stroke="#B5DDF7"
        strokeWidth="1.6"
      />

      {/* Soft pastel visor */}
      <Rect
        x="38.8"
        y="44"
        width="28.4"
        height="18.6"
        rx="9"
        fill="#CBE8FB"
        fillOpacity={0.82}
      />

      {/* Calm friendly eyes & gentle smile looking slightly toward mailbox */}
      <Circle cx="48.2" cy="52.6" r="2.1" fill="#5CB6EE" fillOpacity={0.86} />
      <Circle cx="59.8" cy="52.6" r="2.1" fill="#5CB6EE" fillOpacity={0.86} />
      <Path
        d="M51 57.3C52.7 58.6 55.3 58.6 57 57.3"
        stroke="#5CB6EE"
        strokeOpacity={0.82}
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />

      {/* Little floating robot hands (right hand gently resting near mailbox) */}
      <Ellipse cx="38.5" cy="73" rx="5.2" ry="3" fill="#B9E1FA" fillOpacity={0.82} />
      <Ellipse cx="68.5" cy="70.5" rx="5.2" ry="3" fill="#9FD6F9" fillOpacity={0.88} />
    </Svg>
  );
}

/**
 * Minh họa SVG phong cách pastel xanh trời (giáo trình khóa học, mũ cử nhân, sách mở & kính lúp)
 * dành riêng cho trạng thái trống / không tìm thấy dữ liệu ở phân hệ Học viên & Đào tạo.
 */
export function IgenStudentEmptyIllustration({
  width = 176,
  height = 130,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 144 106" fill="none">
      {/* Ground shadow & soft pastel cloud backdrop */}
      <Ellipse cx="72" cy="91" rx="46" ry="6" fill="#E3F2FD" fillOpacity={0.78} />
      <Path
        d="M30 80C21.5 80 15 73.8 15 65.8C15 58.6 20.2 52.8 27 51.7C29 40.5 38.6 32 50.2 32C56.2 32 61.8 34.2 66 37.9C70 34.7 75 32.8 80.5 32.8C92.2 32.8 101.8 41.8 102.8 53.2C110.2 54.4 115.8 60.5 115.8 68C115.8 75.5 109.6 80 102 80H30Z"
        fill="#E5F4FD"
        fillOpacity={0.78}
      />

      {/* Subtle floating sparkles & accent dots */}
      <Path
        d="M113 21L114.3 24.4L117.7 25.7L114.3 27L113 30.4L111.7 27L108.3 25.7L111.7 24.4L113 21Z"
        fill="#9FD8FA"
        fillOpacity={0.82}
      />
      <Circle cx="23" cy="23" r="2.5" fill="#A9DDFB" fillOpacity={0.72} />
      <Circle cx="122" cy="36" r="1.8" fill="#BCE6FC" fillOpacity={0.75} />
      <Circle cx="26" cy="46" r="1.6" fill="#BCE6FC" fillOpacity={0.75} />

      {/* Back course syllabus / curriculum card on the left */}
      <Rect
        x="36"
        y="31"
        width="50"
        height="48"
        rx="8"
        fill="#FFFFFF"
        fillOpacity={0.96}
        stroke="#B5DDF7"
        strokeWidth="1.5"
      />
      {/* Syllabus card pastel header strip */}
      <Path
        d="M36.8 38.5C36.8 34.8 39.8 31.8 43.5 31.8H78.5C82.2 31.8 85.2 34.8 85.2 38.5V41H36.8V38.5Z"
        fill="#EAF6FE"
        fillOpacity={0.92}
      />
      <Circle cx="68.5" cy="36.4" r="1.5" fill="#9FD6F9" />
      <Circle cx="73.5" cy="36.4" r="1.5" fill="#B5DDF7" />
      <Circle cx="78.5" cy="36.4" r="1.5" fill="#CBE8FB" />

      {/* Lesson outline rows on syllabus card */}
      <Rect x="42.5" y="45.5" width="5.2" height="5.2" rx="1.6" fill="#CBE8FB" />
      <Path d="M51.5 48.1H72" stroke="#9FD6F9" strokeWidth="1.9" strokeLinecap="round" />
      <Rect x="42.5" y="54.2" width="5.2" height="5.2" rx="1.6" fill="#CBE8FB" />
      <Path d="M51.5 56.8H66" stroke="#B5DDF7" strokeWidth="1.8" strokeLinecap="round" />
      <Rect x="42.5" y="62.9" width="5.2" height="5.2" rx="1.6" fill="#D3ECFC" />
      <Path d="M51.5 65.5H61" stroke="#CBE8FB" strokeWidth="1.8" strokeLinecap="round" />

      {/* Graduation cap (mortarboard) resting on top-left corner of syllabus card */}
      <Path
        d="M46 19.5L28 26.3L46 33.1L64 26.3L46 19.5Z"
        fill="#7AC8F8"
        fillOpacity={0.94}
        stroke="#5CB6EE"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
      <Path
        d="M36.5 29.5V34.1C36.5 35.8 40.8 37.3 46 37.3C51.2 37.3 55.5 35.8 55.5 34.1V29.5L46 33.1L36.5 29.5Z"
        fill="#9FD6F9"
        fillOpacity={0.94}
      />
      {/* Cap button & hanging tassel */}
      <Circle cx="46" cy="26.1" r="1.6" fill="#FFFFFF" fillOpacity={0.94} />
      <Path
        d="M31.5 27.8V36.8"
        stroke="#5CB6EE"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <Circle cx="31.5" cy="38.2" r="2" fill="#7AC8F8" />

      {/* Open course textbook / notebook in front-right */}
      {/* Book back cover */}
      <Path
        d="M56 54C56 51.8 57.8 50 60 50H108C110.2 50 112 51.8 112 54V78C112 80.2 110.2 82 108 82H60C57.8 82 56 80.2 56 78V54Z"
        fill="#D3ECFC"
        fillOpacity={0.88}
      />
      {/* Left open page */}
      <Path
        d="M59.5 48.5C67 48.5 77.5 50 84 53.5V77.5C77.5 74.2 67 73 59.5 73V48.5Z"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#B5DDF7"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Right open page */}
      <Path
        d="M108.5 48.5C101 48.5 90.5 50 84 53.5V77.5C90.5 74.2 101 73 108.5 73V48.5Z"
        fill="#F5FBFF"
        fillOpacity={0.98}
        stroke="#B5DDF7"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
      {/* Soft text lines on pages */}
      <Path d="M64.5 56H77.5" stroke="#7AC8F8" strokeWidth="1.9" strokeLinecap="round" strokeOpacity={0.85} />
      <Path d="M64.5 61.5H76M64.5 66.8H73.5" stroke="#9FD6F9" strokeWidth="1.6" strokeLinecap="round" strokeOpacity={0.8} />
      <Path d="M89.5 56H95.5M89.5 61.5H101.5M89.5 66.8H97.5" stroke="#9FD6F9" strokeWidth="1.6" strokeLinecap="round" strokeOpacity={0.75} />
      {/* Bookmark ribbon */}
      <Path d="M97.8 49.4V59.5L100.6 57.3L103.4 59.5V49.4Z" fill="#7AC8F8" fillOpacity={0.9} />

      {/* Floating magnifying glass overlapping bottom-right of textbook */}
      <Circle
        cx="107.5"
        cy="72"
        r="9"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#66BCEF"
        strokeWidth="2"
      />
      <Circle cx="107.5" cy="72" r="5.5" fill="#E5F4FD" fillOpacity={0.88} />
      <Path
        d="M104.8 69.3C105.6 68.4 106.8 68 108 68.1"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <Path
        d="M114.2 78.7L120.4 84.9"
        stroke="#5CB6EE"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IgenStudentEmptyState({
  message = 'Chưa có dữ liệu',
  compact = false,
}: IgenEmptyStateProps) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <IgenStudentEmptyIllustration
        width={compact ? 144 : 176}
        height={compact ? 106 : 130}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

/**
 * Minh họa SVG phong cách pastel xanh trời (bảng chấm công, mũ bảo hộ, cặp hồ sơ dự án & kính lúp)
 * dành riêng cho trạng thái trống / không tìm thấy dữ liệu ở phân hệ Lao động.
 */
export function IgenWorkerEmptyIllustration({
  width = 176,
  height = 130,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 144 106" fill="none">
      {/* Ground shadow & soft pastel cloud backdrop */}
      <Ellipse cx="72" cy="91" rx="46" ry="6" fill="#E3F2FD" fillOpacity={0.78} />
      <Path
        d="M30 80C21.5 80 15 73.8 15 65.8C15 58.6 20.2 52.8 27 51.7C29 40.5 38.6 32 50.2 32C56.2 32 61.8 34.2 66 37.9C70 34.7 75 32.8 80.5 32.8C92.2 32.8 101.8 41.8 102.8 53.2C110.2 54.4 115.8 60.5 115.8 68C115.8 75.5 109.6 80 102 80H30Z"
        fill="#E5F4FD"
        fillOpacity={0.78}
      />

      {/* Subtle floating sparkles & accent dots */}
      <Path
        d="M24 26L25.3 29.4L28.7 30.7L25.3 32L24 35.4L22.7 32L19.3 30.7L22.7 29.4L24 26Z"
        fill="#9FD8FA"
        fillOpacity={0.82}
      />
      <Circle cx="116" cy="27" r="2.8" fill="#A9DDFB" fillOpacity={0.72} />
      <Circle cx="122" cy="36" r="1.7" fill="#BCE6FC" fillOpacity={0.75} />
      <Circle cx="29" cy="45" r="1.6" fill="#BCE6FC" fillOpacity={0.75} />

      {/* Back labor roster / attendance clipboard on the left */}
      <Rect
        x="38"
        y="29"
        width="44"
        height="50"
        rx="7.5"
        fill="#FFFFFF"
        fillOpacity={0.96}
        stroke="#B5DDF7"
        strokeWidth="1.5"
      />
      {/* Clipboard pastel header & top clip */}
      <Path
        d="M38.8 36.2C38.8 32.6 41.7 29.8 45.3 29.8H74.7C78.3 29.8 81.2 32.6 81.2 36.2V38.5H38.8V36.2Z"
        fill="#EAF6FE"
        fillOpacity={0.9}
      />
      <Rect x="52" y="25.5" width="16" height="6.5" rx="3.2" fill="#8ACFF9" fillOpacity={0.94} />
      <Rect x="56.2" y="27.5" width="7.6" height="2.4" rx="1.2" fill="#FFFFFF" fillOpacity={0.95} />

      {/* Checklist rows inside clipboard */}
      <Rect x="44.5" y="42.5" width="5.2" height="5.2" rx="1.6" fill="#CBE8FB" />
      <Path d="M53.5 45.1H73" stroke="#9FD6F9" strokeWidth="1.9" strokeLinecap="round" />
      <Rect x="44.5" y="51.2" width="5.2" height="5.2" rx="1.6" fill="#CBE8FB" />
      <Path d="M53.5 53.8H68.5" stroke="#B5DDF7" strokeWidth="1.8" strokeLinecap="round" />
      <Rect x="44.5" y="59.9" width="5.2" height="5.2" rx="1.6" fill="#D3ECFC" />
      <Path d="M53.5 62.5H64" stroke="#CBE8FB" strokeWidth="1.8" strokeLinecap="round" />

      {/* Project & contract briefcase on the right */}
      {/* Briefcase handle */}
      <Path
        d="M80.5 46V42.5C80.5 40.6 82 39 84 39H92C94 39 95.5 40.6 95.5 42.5V46"
        stroke="#95CBEF"
        strokeWidth="2.4"
        strokeLinecap="round"
        fill="none"
      />
      {/* Briefcase body */}
      <Rect
        x="64"
        y="46"
        width="48"
        height="34"
        rx="7.5"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#B5DDF7"
        strokeWidth="1.6"
      />
      {/* Soft top flap */}
      <Path
        d="M64.8 53.5C64.8 49.8 67.8 46.8 71.5 46.8H104.5C108.2 46.8 111.2 49.8 111.2 53.5V59.5C111.2 60.6 110.3 61.5 109.2 61.5H66.8C65.7 61.5 64.8 60.6 64.8 59.5V53.5Z"
        fill="#EAF6FE"
        fillOpacity={0.9}
      />
      {/* Flap divider line & center clasp */}
      <Path d="M65 61.5H111" stroke="#B5DDF7" strokeWidth="1.4" />
      <Rect x="83.5" y="58" width="9" height="7" rx="2.5" fill="#7AC8F8" fillOpacity={0.92} />
      <Circle cx="88" cy="61.5" r="1.3" fill="#FFFFFF" />
      {/* Subtle document lines inside bottom half */}
      <Path
        d="M72 69.5H87M72 73.8H82.5"
        stroke="#9FD6F9"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity={0.78}
      />

      {/* Safety hard hat (mũ bảo hộ) resting in front-left */}
      <Path
        d="M31 75.5V72.5C31 63.4 38.2 56.5 47 56.5C55.8 56.5 63 63.4 63 72.5V75.5H31Z"
        fill="#8ACFF9"
        fillOpacity={0.95}
        stroke="#5CB6EE"
        strokeWidth="1.3"
      />
      {/* Soft curved dome highlight */}
      <Path
        d="M36 70.5C36.6 65.5 39.8 61.8 44 60.5"
        stroke="#EAF6FE"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeOpacity={0.8}
      />
      {/* Center protective ridge on hard hat */}
      <Rect x="44.5" y="54.5" width="5" height="14" rx="2.5" fill="#5CB6EE" fillOpacity={0.88} />
      <Rect x="46" y="56.5" width="1.4" height="6.5" rx="0.7" fill="#FFFFFF" fillOpacity={0.7} />
      {/* Hard hat brim */}
      <Rect
        x="27.5"
        y="74"
        width="39"
        height="4.6"
        rx="2.3"
        fill="#7AC8F8"
        stroke="#5CB6EE"
        strokeWidth="1"
      />

      {/* Floating magnifying glass overlapping bottom-right of briefcase */}
      <Circle
        cx="109"
        cy="72"
        r="8.8"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#66BCEF"
        strokeWidth="2"
      />
      <Circle cx="109" cy="72" r="5.3" fill="#E5F4FD" fillOpacity={0.88} />
      <Path
        d="M106.4 69.4C107.2 68.5 108.4 68.1 109.6 68.2"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <Path
        d="M115.5 78.5L121.5 84.5"
        stroke="#5CB6EE"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IgenWorkerEmptyState({
  message = 'Chưa có dữ liệu',
  detail,
  compact = false,
}: IgenEmptyStateProps & { detail?: string }) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <IgenWorkerEmptyIllustration
        width={compact ? 144 : 176}
        height={compact ? 106 : 130}
      />
      <Text style={styles.message}>{message}</Text>
      {detail ? <Text style={styles.detail}>{detail}</Text> : null}
    </View>
  );
}

/**
 * Minh họa SVG phong cách pastel xanh trời (hồ sơ nhân sự, thẻ nhân viên & kính lúp)
 * dành riêng cho trạng thái trống / không tìm thấy dữ liệu ở phân hệ Nhân sự.
 */
export function IgenHrEmptyIllustration({
  width = 176,
  height = 130,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 144 106" fill="none">
      {/* Ground shadow & soft pastel cloud backdrop */}
      <Ellipse cx="72" cy="91" rx="46" ry="6" fill="#E3F2FD" fillOpacity={0.78} />
      <Path
        d="M30 80C21.5 80 15 73.8 15 65.8C15 58.6 20.2 52.8 27 51.7C29 40.5 38.6 32 50.2 32C56.2 32 61.8 34.2 66 37.9C70 34.7 75 32.8 80.5 32.8C92.2 32.8 101.8 41.8 102.8 53.2C110.2 54.4 115.8 60.5 115.8 68C115.8 75.5 109.6 80 102 80H30Z"
        fill="#E5F4FD"
        fillOpacity={0.78}
      />

      {/* Subtle floating sparkles & accent dots */}
      <Path
        d="M25 26L26.3 29.4L29.7 30.7L26.3 32L25 35.4L23.7 32L20.3 30.7L23.7 29.4L25 26Z"
        fill="#9FD8FA"
        fillOpacity={0.82}
      />
      <Circle cx="117" cy="27" r="2.8" fill="#A9DDFB" fillOpacity={0.72} />
      <Circle cx="123" cy="36" r="1.7" fill="#BCE6FC" fillOpacity={0.75} />
      <Circle cx="31" cy="44" r="1.6" fill="#BCE6FC" fillOpacity={0.75} />

      {/* Back HR dossier folder (left-tilted subtle layer) */}
      <Path
        d="M34 39C34 36.2 36.2 34 39 34H51.5C53.2 34 54.7 34.9 55.6 36.3L57.2 39H76C78.8 39 81 41.2 81 44V74C81 76.8 78.8 79 76 79H39C36.2 79 34 76.8 34 74V39Z"
        fill="#D3ECFC"
        fillOpacity={0.82}
        stroke="#B5DDF7"
        strokeWidth="1.4"
      />
      {/* Mini org-chart nodes inside left dossier peek */}
      <Circle cx="45.5" cy="50" r="3" fill="#9FD6F9" fillOpacity={0.9} />
      <Path
        d="M45.5 53V58.5M40.5 58.5H50.5M40.5 58.5V62M50.5 58.5V62"
        stroke="#8ACFF9"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <Circle cx="40.5" cy="64" r="2.2" fill="#B5DDF7" />
      <Circle cx="50.5" cy="64" r="2.2" fill="#B5DDF7" />

      {/* Front HR Employee ID Card / Personnel Profile Card */}
      {/* Lanyard clip slot at top center of card */}
      <Rect x="74" y="25.5" width="16" height="6.5" rx="3.2" fill="#8ACFF9" fillOpacity={0.92} />
      <Rect x="78.2" y="27.5" width="7.6" height="2.4" rx="1.2" fill="#FFFFFF" fillOpacity={0.94} />

      {/* Card body */}
      <Rect
        x="53"
        y="30.5"
        width="58"
        height="50"
        rx="9"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#B5DDF7"
        strokeWidth="1.6"
      />
      {/* Soft pastel top header strip */}
      <Path
        d="M53.8 39.2C53.8 34.8 57.4 31.3 61.8 31.3H102.2C106.6 31.3 110.2 34.8 110.2 39.2V42H53.8V39.2Z"
        fill="#EAF6FE"
        fillOpacity={0.92}
      />
      {/* Tiny decorative dots on header strip */}
      <Circle cx="62" cy="36.8" r="1.5" fill="#9FD6F9" />
      <Circle cx="67" cy="36.8" r="1.5" fill="#B5DDF7" />

      {/* Employee avatar silhouette inside card */}
      <Circle cx="70.5" cy="56.5" r="9" fill="#D3ECFC" fillOpacity={0.9} />
      <Circle cx="70.5" cy="53.8" r="3.1" fill="#7AC8F8" fillOpacity={0.92} />
      <Path
        d="M64.5 62.5C65.6 59.4 67.9 58.2 70.5 58.2C73.1 58.2 75.4 59.4 76.5 62.5"
        stroke="#7AC8F8"
        strokeWidth="1.9"
        strokeLinecap="round"
        fill="none"
      />

      {/* Profile info lines beside avatar */}
      <Path d="M84.5 51.5H102" stroke="#7AC8F8" strokeWidth="2.3" strokeLinecap="round" />
      <Path d="M84.5 57.2H98.5" stroke="#B5DDF7" strokeWidth="2" strokeLinecap="round" />
      <Path d="M84.5 62.8H94.5" stroke="#CBE8FB" strokeWidth="2" strokeLinecap="round" />

      {/* Bottom dashed footer strip */}
      <Path
        d="M62 72.2H95"
        stroke="#D3ECFC"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeDasharray="3.2 3.2"
      />

      {/* Floating magnifying glass overlapping bottom-right of card */}
      <Circle
        cx="107.5"
        cy="71.5"
        r="9.2"
        fill="#FFFFFF"
        fillOpacity={0.98}
        stroke="#66BCEF"
        strokeWidth="2"
      />
      <Circle cx="107.5" cy="71.5" r="5.6" fill="#E5F4FD" fillOpacity={0.88} />
      <Path
        d="M104.8 68.8C105.6 67.9 106.8 67.5 108 67.6"
        stroke="#FFFFFF"
        strokeWidth="1.6"
        strokeLinecap="round"
      />
      <Path
        d="M114.3 78.3L120.5 84.5"
        stroke="#5CB6EE"
        strokeWidth="2.8"
        strokeLinecap="round"
      />
    </Svg>
  );
}

export function IgenHrEmptyState({
  message = 'Chưa có dữ liệu',
  compact = false,
}: IgenEmptyStateProps) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <IgenHrEmptyIllustration
        width={compact ? 144 : 176}
        height={compact ? 106 : 130}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

/**
 * Minh họa SVG riêng cho phân hệ Báo giá / Dự toán / Hợp đồng / Bảng giá (không dùng mascot).
 */
export function IgenQuotationEmptyIllustration({
  width = 176,
  height = 130,
}: {
  width?: number;
  height?: number;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 160 118" fill="none">
      {/* Soft pastel sky aura */}
      <Ellipse cx="80" cy="60" rx="58" ry="42" fill="#EEF6FF" fillOpacity={0.85} />
      <Ellipse cx="80" cy="98" rx="44" ry="7.5" fill="#DCEBFB" fillOpacity={0.75} />

      {/* Subtle floating geometric accents */}
      <Circle cx="28" cy="40" r="3.4" fill="#CBE4FD" />
      <Circle cx="133" cy="36" r="2.6" fill="#BFDBFE" />
      <Path
        d="M126 24V30M123 27H129"
        stroke="#7CC4F8"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <Path
        d="M32 76V81M29.5 78.5H34.5"
        stroke="#93C5FD"
        strokeWidth="1.5"
        strokeLinecap="round"
      />

      {/* Back tilted price-sheet / estimate sheet */}
      <G transform="rotate(-7 76 58)">
        <Rect
          x="43"
          y="22"
          width="58"
          height="70"
          rx="10"
          fill="#F5FAFF"
          stroke="#C8E1FA"
          strokeWidth="1.6"
        />
        <Rect x="51" y="32" width="24" height="4" rx="2" fill="#D4E8FC" />
        <Rect x="51" y="42" width="38" height="3.2" rx="1.6" fill="#E3F0FD" />
        <Rect x="51" y="50" width="32" height="3.2" rx="1.6" fill="#E3F0FD" />
      </G>

      {/* Main crisp quotation / invoice document card */}
      <Rect
        x="52"
        y="18"
        width="62"
        height="76"
        rx="11"
        fill="#FFFFFF"
        stroke="#93C5FD"
        strokeWidth="1.8"
      />

      {/* Document pastel header strip */}
      <Rect x="59" y="25" width="48" height="12" rx="5" fill="#E8F3FF" />
      <Circle cx="66" cy="31" r="2.6" fill="#60A5FA" />
      <Rect x="72" y="29.4" width="22" height="3.2" rx="1.6" fill="#93C5FD" />

      {/* Line-item rows (left description + right price pill) */}
      <Rect x="60" y="45" width="24" height="3.4" rx="1.7" fill="#CBD5E1" />
      <Rect x="91" y="45" width="15" height="3.4" rx="1.7" fill="#BFDBFE" />

      <Rect x="60" y="54.5" width="20" height="3.4" rx="1.7" fill="#DCE5F2" />
      <Rect x="91" y="54.5" width="15" height="3.4" rx="1.7" fill="#D5E7FC" />

      <Rect x="60" y="64" width="26" height="3.4" rx="1.7" fill="#DCE5F2" />
      <Rect x="91" y="64" width="15" height="3.4" rx="1.7" fill="#D5E7FC" />

      {/* Dashed subtotal divider */}
      <Path
        d="M60 74.5H106"
        stroke="#D3E7FC"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeDasharray="3 3"
      />

      {/* Total bar */}
      <Rect x="60" y="80" width="16" height="4" rx="2" fill="#93C5FD" />
      <Rect x="84" y="80" width="22" height="4" rx="2" fill="#3B82F6" fillOpacity={0.75} />

      {/* Floating pastel price-tag / coin badge at bottom-right */}
      <Circle
        cx="114"
        cy="78"
        r="13.5"
        fill="#FFFFFF"
        stroke="#60A5FA"
        strokeWidth="2"
      />
      <Circle cx="114" cy="78" r="9.8" fill="#EFF6FF" />
      <Path
        d="M114 72.2V83.8M117.1 74.6C116.5 73.7 115.4 73.3 114 73.3C112.1 73.3 111 74.2 111 75.5C111 76.9 112.1 77.4 114 77.9C115.9 78.4 117.1 79 117.1 80.5C117.1 81.9 115.8 82.8 113.9 82.8C112.3 82.8 111.2 82.2 110.7 81.3"
        stroke="#2563EB"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

export function IgenQuotationEmptyState({
  message = 'Chưa có dữ liệu',
  compact = false,
}: IgenEmptyStateProps) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <IgenQuotationEmptyIllustration
        width={compact ? 144 : 176}
        height={compact ? 106 : 130}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

export type IgenOverviewEmptyVariant =
  | 'chart'
  | 'breakdown'
  | 'list'
  | 'calendar'
  | 'document';

/**
 * Minh họa SVG phong cách pastel xanh trời với 5 biến thể theo ngữ cảnh widget
 * (biểu đồ cột, phân bổ tỷ trọng, danh sách, lịch hẹn/hạn mức, chứng từ/báo cáo)
 * để các mục trống trong màn Tổng quan không bị lặp lại cùng 1 hình.
 */
export function IgenOverviewEmptyIllustration({
  width = 168,
  height = 124,
  variant = 'chart',
}: {
  width?: number;
  height?: number;
  variant?: IgenOverviewEmptyVariant;
}) {
  return (
    <Svg width={width} height={height} viewBox="0 0 144 106" fill="none">
      {/* Ground shadow & soft pastel cloud backdrop */}
      <Ellipse cx="72" cy="91" rx="46" ry="6" fill="#E3F2FD" fillOpacity={0.78} />
      <Path
        d="M30 80C21.5 80 15 73.8 15 65.8C15 58.6 20.2 52.8 27 51.7C29 40.5 38.6 32 50.2 32C56.2 32 61.8 34.2 66 37.9C70 34.7 75 32.8 80.5 32.8C92.2 32.8 101.8 41.8 102.8 53.2C110.2 54.4 115.8 60.5 115.8 68C115.8 75.5 109.6 80 102 80H30Z"
        fill="#E5F4FD"
        fillOpacity={0.78}
      />

      {/* Subtle floating sparkles & accent dots */}
      <Path
        d="M24 25L25.3 28.4L28.7 29.7L25.3 31L24 34.4L22.7 31L19.3 29.7L22.7 28.4L24 25Z"
        fill="#9FD8FA"
        fillOpacity={0.82}
      />
      <Circle cx="117" cy="25" r="2.8" fill="#A9DDFB" fillOpacity={0.72} />
      <Circle cx="123" cy="35" r="1.7" fill="#BCE6FC" fillOpacity={0.75} />

      {variant === 'chart' ? (
        <>
          {/* Bar chart & trend card */}
          <Rect
            x="34"
            y="27"
            width="76"
            height="52"
            rx="9"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.6"
          />
          <Path
            d="M34.8 35.5C34.8 31.3 38.2 27.8 42.4 27.8H101.6C105.8 27.8 109.2 31.3 109.2 35.5V38.5H34.8V35.5Z"
            fill="#EAF6FE"
            fillOpacity={0.94}
          />
          <Circle cx="42.5" cy="33.2" r="1.6" fill="#8ACFF9" />
          <Circle cx="48" cy="33.2" r="1.6" fill="#B5DDF7" />
          <Circle cx="53.5" cy="33.2" r="1.6" fill="#CBE8FB" />
          <Rect x="86" y="31" width="16.5" height="4.4" rx="2.2" fill="#D3ECFC" />

          {/* Grid baselines */}
          <Path d="M44 50H100M44 60H100" stroke="#EEF7FE" strokeWidth="1.2" />
          <Path d="M44 70H100" stroke="#CBE8FB" strokeWidth="1.5" strokeLinecap="round" />

          {/* 5 pastel vertical bars */}
          <Rect x="48" y="59" width="7" height="10.5" rx="2.2" fill="#D3ECFC" />
          <Rect x="59" y="53" width="7" height="16.5" rx="2.2" fill="#B5DDF7" />
          <Rect x="70" y="56" width="7" height="13.5" rx="2.2" fill="#9FD6F9" />
          <Rect x="81" y="47" width="7" height="22.5" rx="2.2" fill="#7AC8F8" />
          <Rect x="92" y="51" width="7" height="18.5" rx="2.2" fill="#9FD6F9" />

          {/* Rising trend curve */}
          <Path
            d="M51.5 54L62.5 48L73.5 50.5L84.5 42.5L95.5 45.5"
            stroke="#5CB6EE"
            strokeWidth="1.7"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx="84.5" cy="42.5" r="2.2" fill="#5CB6EE" />
          <Circle cx="95.5" cy="45.5" r="1.8" fill="#7AC8F8" />

          {/* Floating mini KPI sparkline badge bottom-left */}
          <Rect
            x="23"
            y="55"
            width="28"
            height="22"
            rx="6.5"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.5"
          />
          <Path
            d="M28.5 68L33 64L36.5 66L43.5 60"
            stroke="#66BCEF"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Circle cx="43.5" cy="60" r="1.7" fill="#5CB6EE" />
        </>
      ) : null}

      {variant === 'breakdown' ? (
        <>
          {/* Donut & proportion breakdown card */}
          <Rect
            x="31"
            y="29"
            width="82"
            height="50"
            rx="9"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.6"
          />
          {/* Left large pastel donut chart */}
          <Circle cx="56" cy="54" r="14.5" stroke="#E5F4FD" strokeWidth="6" fill="none" />
          <Path
            d="M56 39.5A14.5 14.5 0 0 1 70.5 54"
            stroke="#7AC8F8"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M70.5 54A14.5 14.5 0 0 1 56 68.5"
            stroke="#A9DDFB"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <Path
            d="M56 68.5A14.5 14.5 0 0 1 43.4 61.2"
            stroke="#CBE8FB"
            strokeWidth="6"
            strokeLinecap="round"
            fill="none"
          />
          <Circle cx="56" cy="54" r="5" fill="#F5FBFF" />

          {/* Right legend rows */}
          <Circle cx="81" cy="43.5" r="2.8" fill="#7AC8F8" />
          <Path d="M87.5 43.5H104" stroke="#8ACFF9" strokeWidth="2.4" strokeLinecap="round" />

          <Circle cx="81" cy="54" r="2.8" fill="#A9DDFB" />
          <Path d="M87.5 54H101" stroke="#B5DDF7" strokeWidth="2.2" strokeLinecap="round" />

          <Circle cx="81" cy="64.5" r="2.8" fill="#CBE8FB" />
          <Path d="M87.5 64.5H98" stroke="#D3ECFC" strokeWidth="2.2" strokeLinecap="round" />

          {/* Floating percentage pill top-right */}
          <Rect
            x="92"
            y="22"
            width="25"
            height="14"
            rx="7"
            fill="#8ACFF9"
            fillOpacity={0.94}
          />
          <Path d="M99 29H110" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" />
        </>
      ) : null}

      {variant === 'list' ? (
        <>
          {/* Stacked checklist / items board */}
          <Rect
            x="40"
            y="25"
            width="64"
            height="54"
            rx="8.5"
            fill="#EAF6FE"
            fillOpacity={0.85}
            stroke="#CBE8FB"
            strokeWidth="1.4"
          />
          {/* Top floating item card */}
          <Rect
            x="32"
            y="32"
            width="76"
            height="18"
            rx="6.5"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.5"
          />
          <Circle cx="42.5" cy="41" r="4.5" fill="#D3ECFC" />
          <Path
            d="M40.5 41L42 42.5L45 39.5"
            stroke="#5CB6EE"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <Path d="M51.5 39H84" stroke="#7AC8F8" strokeWidth="2.2" strokeLinecap="round" />
          <Path d="M51.5 43.8H72" stroke="#CBE8FB" strokeWidth="1.8" strokeLinecap="round" />
          <Rect x="91" y="38.2" width="11" height="5.6" rx="2.8" fill="#E5F4FD" />

          {/* Middle floating item card */}
          <Rect
            x="36"
            y="53.5"
            width="72"
            height="18"
            rx="6.5"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.5"
          />
          <Circle cx="46.5" cy="62.5" r="4.5" fill="#E5F4FD" />
          <Circle cx="46.5" cy="62.5" r="1.8" fill="#8ACFF9" />
          <Path d="M55.5 60.5H85" stroke="#9FD6F9" strokeWidth="2.1" strokeLinecap="round" />
          <Path d="M55.5 65.2H74" stroke="#D3ECFC" strokeWidth="1.8" strokeLinecap="round" />

          {/* Bottom soft peek line */}
          <Path d="M46 76H94" stroke="#B5DDF7" strokeWidth="2" strokeLinecap="round" strokeDasharray="4 4" />
        </>
      ) : null}

      {variant === 'calendar' ? (
        <>
          {/* Pastel calendar sheet */}
          <Rect
            x="36"
            y="30"
            width="66"
            height="50"
            rx="9"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.6"
          />
          {/* Calendar header */}
          <Path
            d="M36.8 38.5C36.8 34.2 40.2 30.8 44.5 30.8H93.5C97.8 30.8 101.2 34.2 101.2 38.5V43H36.8V38.5Z"
            fill="#8ACFF9"
            fillOpacity={0.88}
          />
          {/* Binding rings */}
          <Rect x="49" y="25" width="5" height="10" rx="2.5" fill="#5CB6EE" />
          <Rect x="84" y="25" width="5" height="10" rx="2.5" fill="#5CB6EE" />

          {/* Calendar date grid */}
          <Rect x="45" y="49" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />
          <Rect x="57.5" y="49" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />
          <Rect x="70" y="49" width="8.5" height="7.5" rx="2.2" fill="#CBE8FB" />
          <Rect x="82.5" y="49" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />

          <Rect x="45" y="61" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />
          <Rect x="57.5" y="61" width="8.5" height="7.5" rx="2.2" fill="#7AC8F8" />
          <Rect x="70" y="61" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />
          <Rect x="82.5" y="61" width="8.5" height="7.5" rx="2.2" fill="#E5F4FD" />

          {/* Floating clock badge bottom-right */}
          <Circle
            cx="103"
            cy="70"
            r="11"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#66BCEF"
            strokeWidth="1.9"
          />
          <Circle cx="103" cy="70" r="7.5" fill="#EAF6FE" />
          <Path
            d="M103 65.5V70L106.2 72"
            stroke="#5CB6EE"
            strokeWidth="1.9"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : null}

      {variant === 'document' ? (
        <>
          {/* Back ledger / folder sheet */}
          <Rect
            x="38"
            y="28"
            width="50"
            height="52"
            rx="8"
            fill="#EAF6FE"
            fillOpacity={0.92}
            stroke="#B5DDF7"
            strokeWidth="1.4"
          />
          {/* Front report / invoice document */}
          <Path
            d="M50 32C50 28.7 52.7 26 56 26H86L100 40V73C100 76.3 97.3 79 94 79H56C52.7 79 50 76.3 50 73V32Z"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#B5DDF7"
            strokeWidth="1.6"
            strokeLinejoin="round"
          />
          {/* Folded page corner */}
          <Path
            d="M86 26V36C86 38.2 87.8 40 90 40H100L86 26Z"
            fill="#D3ECFC"
            stroke="#B5DDF7"
            strokeWidth="1.3"
            strokeLinejoin="round"
          />
          {/* Document summary header & lines */}
          <Rect x="58" y="36" width="20" height="5.5" rx="2.75" fill="#8ACFF9" fillOpacity={0.9} />
          <Path d="M58 48.5H91" stroke="#9FD6F9" strokeWidth="2.1" strokeLinecap="round" />
          <Path d="M58 55.5H87" stroke="#B5DDF7" strokeWidth="2" strokeLinecap="round" />
          <Path d="M58 62.5H81" stroke="#CBE8FB" strokeWidth="2" strokeLinecap="round" />
          <Path d="M58 69.5H74" stroke="#D3ECFC" strokeWidth="2" strokeLinecap="round" />

          {/* Floating magnifying glass overlapping bottom-right */}
          <Circle
            cx="104"
            cy="71"
            r="9"
            fill="#FFFFFF"
            fillOpacity={0.98}
            stroke="#66BCEF"
            strokeWidth="2"
          />
          <Circle cx="104" cy="71" r="5.4" fill="#E5F4FD" fillOpacity={0.88} />
          <Path
            d="M110.6 77.6L116.5 83.5"
            stroke="#5CB6EE"
            strokeWidth="2.8"
            strokeLinecap="round"
          />
        </>
      ) : null}
    </Svg>
  );
}

export function IgenOverviewEmptyState({
  message = 'Chưa có dữ liệu',
  compact = false,
  variant = 'chart',
}: IgenEmptyStateProps & { variant?: IgenOverviewEmptyVariant }) {
  return (
    <View style={[styles.wrap, compact && styles.wrapCompact]}>
      <IgenOverviewEmptyIllustration
        width={compact ? 148 : 168}
        height={compact ? 109 : 124}
        variant={variant}
      />
      <Text style={styles.message}>{message}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 20,
    paddingHorizontal: 16,
    gap: 8,
  },
  wrapCompact: {
    paddingVertical: 12,
    gap: 6,
  },
  message: {
    color: '#8A96A8',
    fontSize: 12.5,
    fontWeight: '300',
    textAlign: 'center',
    lineHeight: 18,
    letterSpacing: 0.15,
  },
  detail: {
    color: '#9BA6B6',
    fontSize: 11.5,
    fontWeight: '300',
    textAlign: 'center',
    lineHeight: 16.5,
    maxWidth: 260,
  },
});
