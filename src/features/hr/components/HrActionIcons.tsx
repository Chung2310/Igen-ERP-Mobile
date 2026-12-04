import React from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

type IconProps = {
  size?: number;
  color?: string;
};

const DEFAULT_COLOR = '#64748B';

/**
 * Custom monochrome action icons designed specifically for iGen ERP Mobile HR detail menus.
 * Keeps the understated neutral slate palette (#64748B) with bespoke geometric silhouettes.
 */

/** Chỉnh sửa: tờ hồ sơ kèm bút cách điệu */
export function HrEditIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M5.5 4.5H13.5C14.3 4.5 15 5.2 15 6V9.2"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <Path
        d="M15 15.2V18C15 19.1 14.1 20 13 20H6C4.9 20 4 19.1 4 18V6.5C4 5.4 4.9 4.5 6 4.5H13.5"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M7.2 9.5H11.2M7.2 13H10.2"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <Path
        d="M12.6 15.9L18.4 10.1C19.05 9.45 20.1 9.45 20.75 10.1C21.4 10.75 21.4 11.8 20.75 12.45L14.95 18.25L11.75 19.1L12.6 15.9Z"
        fill="#FFFFFF"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M17.2 11.3L19.55 13.65"
        stroke={color}
        strokeWidth="1.45"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Trưởng nhóm: huy hiệu vương miện 3 đỉnh đính ngọc đơn sắc */
export function HrLeaderCrownIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M4.2 16.5L3.3 8.8L8.4 12.1L12 6.4L15.6 12.1L20.7 8.8L19.8 16.5C19.68 17.52 18.82 18.3 17.8 18.3H6.2C5.18 18.3 4.32 17.52 4.2 16.5Z"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M5.6 15.4H18.4"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <Circle cx="12" cy="4.6" r="1.25" fill={color} />
      <Circle cx="3.3" cy="7.4" r="1.05" fill={color} />
      <Circle cx="20.7" cy="7.4" r="1.05" fill={color} />
      <Circle cx="12" cy="12.6" r="1.15" fill={color} />
    </Svg>
  );
}

/** Xóa: thùng rác thuôn bo góc + nắp nổi thanh mảnh */
export function HrTrashIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6.2 7.8H17.8L16.95 18.45C16.85 19.6 15.9 20.5 14.75 20.5H9.25C8.1 20.5 7.15 19.6 7.05 18.45L6.2 7.8Z"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
        strokeLinejoin="round"
      />
      <Path
        d="M4.5 7.8H19.5"
        stroke={color}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
      <Path
        d="M9.1 7.8V5.6C9.1 4.72 9.82 4 10.7 4H13.3C14.18 4 14.9 4.72 14.9 5.6V7.8"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.15 11.4V16.8M13.85 11.4V16.8"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Tạo tài khoản / Thêm nhân sự quản lý: hồ sơ người + huy hiệu dấu cộng */
export function HrUserPlusIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="10"
        cy="7.6"
        r="3.4"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
      />
      <Path
        d="M3.8 18.8C4.45 15.4 7 13.6 10 13.6C11.95 13.6 13.7 14.35 14.85 15.7"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <Circle cx="17.3" cy="16.8" r="4.3" fill="#FFFFFF" stroke={color} strokeWidth="1.55" />
      <Path
        d="M17.3 14.85V18.75M15.35 16.8H19.25"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Gia hạn / Làm mới: vòng xoay đôi đơn sắc */
export function HrRenewIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx="12" cy="12" r="8.2" fill={color} fillOpacity={0.08} />
      <Path
        d="M18.2 9.4A6.8 6.8 0 0 0 6.8 7.5"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <Path
        d="M15.8 9.6H18.6V6.8"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M5.8 14.6A6.8 6.8 0 0 0 17.2 16.5"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <Path
        d="M8.2 14.4H5.4V17.2"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Duyệt / Xác nhận / Thanh toán: dấu tích trong vòng tròn thanh mảnh */
export function HrApproveIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="12"
        r="8.5"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
      />
      <Path
        d="M8.4 12.2L10.85 14.65L15.75 9.6"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Từ chối / Hủy: dấu X bo tròn trong vòng tròn */
export function HrRejectIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx="12"
        cy="12"
        r="8.5"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
      />
      <Path
        d="M9.15 9.15L14.85 14.85M14.85 9.15L9.15 14.85"
        stroke={color}
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </Svg>
  );
}

/** Đặt lịch phỏng vấn: lịch kèm đồng hồ tròn góc dưới phải */
export function HrScheduleIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3.8"
        y="5.2"
        width="14.8"
        height="13.8"
        rx="2.8"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
      />
      <Path
        d="M3.8 9.6H18.6M7.6 3.5V6.6M14.8 3.5V6.6"
        stroke={color}
        strokeWidth="1.65"
        strokeLinecap="round"
      />
      <Circle cx="17.2" cy="17" r="4.3" fill="#FFFFFF" stroke={color} strokeWidth="1.55" />
      <Path
        d="M17.2 15.1V17.1L18.6 18"
        stroke={color}
        strokeWidth="1.55"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
}

/** Thêm bước / Thêm mục: khung bo góc với dấu cộng */
export function HrAddStepIcon({ size = 20, color = DEFAULT_COLOR }: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x="3.75"
        y="3.75"
        width="16.5"
        height="16.5"
        rx="5"
        fill={color}
        fillOpacity={0.08}
        stroke={color}
        strokeWidth="1.65"
      />
      <Path
        d="M12 8.25V15.75M8.25 12H15.75"
        stroke={color}
        strokeWidth="1.75"
        strokeLinecap="round"
      />
    </Svg>
  );
}
