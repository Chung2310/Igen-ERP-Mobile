export const studioTools = [
  { id: "image", title: "Tạo hình ảnh", description: "Biến ý tưởng thành hình ảnh theo mô tả của bạn", category: "Hình ảnh", image: require('../../../../assets/images/ai-studio/create-image.jpg') },
  { id: "editImage", title: "Chỉnh sửa hình ảnh", description: "Mô tả phần bạn muốn thay đổi trên ảnh", category: "Hình ảnh", image: require('../../../../assets/images/ai-studio/edit-image.jpg') },
  { id: "infographic", title: "Tạo infographic", description: "Trình bày thông tin bằng hình ảnh dễ hiểu", category: "Hình ảnh", image: require('../../../../assets/images/ai-studio/infographic.jpg') },
  { id: "chart", title: "Tạo biểu đồ", description: "Biến dữ liệu thành biểu đồ trực quan", category: "Hình ảnh", image: require('../../../../assets/images/ai-studio/chart.jpg') },
  { id: "video", title: "Tạo video", description: "Tạo video chuyên nghiệp bằng AI từ mô tả, ảnh và video tham chiếu", category: "Video", image: require('../../../../assets/images/ai-studio/create-video.jpg') },
  { id: "speech", title: "Chuyển văn bản thành giọng nói", description: "Tạo audio từ nội dung văn bản", category: "Âm thanh", image: require('../../../../assets/images/ai-studio/speak.jpg') },
  { id: "transcribe", title: "Chuyển giọng nói thành văn bản", description: "Chép lời từ tệp âm thanh", category: "Âm thanh", image: require('../../../../assets/images/ai-studio/transcribe.jpg') },
  { id: "slide", title: "Tạo slide", description: "Biến ý tưởng và tài liệu thành bộ slide thuyết trình", category: "Nội dung", image: require('../../../../assets/images/ai-studio/slide.jpg') },
  { id: "mindmap", title: "Tạo Mindmap", description: "Sắp xếp ý tưởng thành sơ đồ tư duy trực quan", category: "Nội dung", image: require('../../../../assets/images/ai-studio/mindmap.jpg') },
] as const;

export type StudioTool = typeof studioTools[number];

export type StudioAspectRatio = '1:1' | '16:9' | '9:16' | '4:3' | '3:4' | '3:2' | '2:3';

export type StudioSampleGroup =
  | 'Nghệ thuật và sáng tạo'
  | 'Sự kiện và cuộc sống'
  | 'Truyền thông và quảng bá';

export type StudioSample = {
  id: string;
  label: string;
  group: StudioSampleGroup;
  ratio: StudioAspectRatio;
  image: number;
  prompt: string;
};

export const studioSamples: readonly StudioSample[] = [
  // --- 1. Nghệ thuật và sáng tạo ---
  {
    id: "cinematic-portrait-edit",
    label: "Chân dung điện ảnh",
    group: "Nghệ thuật và sáng tạo",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-editorial-portrait.jpg'),
    prompt: "Tạo một bức ảnh chân dung thời trang điện ảnh được chỉnh sửa từ ảnh gốc [đính kèm ảnh gốc]. Giữ lại các đặc điểm khuôn mặt chính của người trong ảnh. Mặc vest đen, chụp từ góc hơi thấp, ánh sáng vàng ấm chiếu từ bên cạnh theo hiệu ứng chiaroscuro, nền gradient đỏ đậm tối giản, phong cách thời trang biên tập.",
  },
  {
    id: "anime",
    label: "Anime",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-anime.jpg'),
    prompt: "Nội dung: [Mô tả nhân vật hoặc bối cảnh.]\n\nVẽ theo phong cách anime Nhật Bản 2D với nét viền mảnh, biểu cảm rõ, đổ bóng theo mảng và ánh viền cam trên tóc. Dựng hậu cảnh nhiều lớp với mái nhà, mây và bầu trời cam chuyển tím.",
  },
  {
    id: "cinema",
    label: "Điện ảnh",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-cinema.jpg'),
    prompt: "Nội dung: [Mô tả chủ thể, bối cảnh hoặc phần cần chỉnh.]\n\nTạo một khung hình phim chân thực, bố cục trung cảnh, chủ thể lệch trái và hậu cảnh có chiều sâu. Dùng xanh teal cho vùng tối, vàng hổ phách cho nguồn sáng có hướng, phản chiếu trên mặt đường ướt và hạt phim nhẹ.",
  },
  {
    id: "period",
    label: "Cổ trang",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-period.jpg'),
    prompt: "Nội dung: [Mô tả chủ thể hoặc gắn ảnh chân dung gốc.]\n\nTạo chân dung cổ trang Việt Nam theo lối chụp ảnh chân thực. Mặc định dùng áo Nhật Bình thêu hoa văn và khăn vành, đặt nhân vật trong sân cung đình Huế với cột gỗ, mái ngói và đèn lồng vàng, ánh sáng ấm, hậu cảnh mờ nhẹ.",
  },
  {
    id: "comic-translation",
    label: "Dịch truyện tranh",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-comic-translation.jpg'),
    prompt: "Dịch toàn bộ nội dung truyện trong ảnh đính kèm sang tiếng Anh, giữ nguyên tên các nhân vật, đường nét cốt truyện và ý nghĩa gốc của từng đoạn. Giữ bố cục khung tranh, nhân vật và phong cách minh họa; chỉ thay nội dung chữ bằng bản dịch rõ ràng, tự nhiên.",
  },
  {
    id: "poster",
    label: "Poster",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-poster.jpg'),
    prompt: "Nội dung: [Mô tả chủ thể, nội dung chữ hoặc phần cần chỉnh.]\n\nTạo hoặc chỉnh sửa ngay một ảnh theo phong cách Poster. Dùng nền giấy kem có vân in nhẹ, mảng hình học chéo nổi bật, tiêu đề sans-serif đậm rất lớn, viết đúng chính tả và dấu tiếng Việt.",
  },
  {
    id: "id-photo",
    label: "Ảnh thẻ",
    group: "Nghệ thuật và sáng tạo",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-id-photo.jpg'),
    prompt: "Nội dung: [Gắn ảnh chân dung cần chuyển sang ảnh thẻ.]\n\nTạo chân dung chính diện chuẩn ảnh thẻ, đầu và vai cân đối, mắt nhìn thẳng, áo sơ mi trắng, nền xanh nhạt trơn và ánh sáng mềm đều hai bên mặt, giữ kết cấu da tự nhiên.",
  },

  // --- 2. Sự kiện và cuộc sống ---
  {
    id: "tet-holiday-notice",
    label: "Thông báo nghỉ Tết",
    group: "Sự kiện và cuộc sống",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-tet-holiday.jpg'),
    prompt: "Tạo ảnh thông báo lịch nghỉ lễ nhân dịp Tết Nguyên Đán. Phần trên là tiêu đề “Thông báo lịch nghỉ Tết Nguyên Đán”, phần dưới hiển thị thời gian nghỉ và thời gian làm việc trở lại, biểu tượng đồng hồ, lịch và họa tiết lễ hội hài hòa, lịch sự, chuyên nghiệp.",
  },
  {
    id: "womens-day",
    label: "Chúc mừng 8/3",
    group: "Sự kiện và cuộc sống",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-womens-day.jpg'),
    prompt: "Thiết kế một ảnh chúc mừng nhân Ngày Quốc tế Phụ nữ 8/3. Câu chúc nổi bật ở trung tâm như “Happy Women’s Day 8/3” hoặc “Tôn vinh phái đẹp”, kết hợp màu hồng, trắng và vàng nhẹ nhàng, tinh tế, thêm logo công ty nếu được cung cấp.",
  },
  {
    id: "igen-national-day",
    label: "Poster quốc khánh",
    group: "Sự kiện và cuộc sống",
    ratio: "3:2",
    image: require('../../../../assets/images/ai-studio/sample-igen-national-day.jpg'),
    prompt: "Tạo poster ngang chào mừng Quốc khánh Việt Nam theo phong cách quảng cáo doanh nghiệp cao cấp. Cờ đỏ sao vàng tung bay ở một phía, đường chân trời thành phố trong ánh bình minh, nhóm nhân sự công sở tự tin ở phía còn lại, điểm nhấn ánh kim vàng và chất ảnh chân thực.",
  },
  {
    id: "beauty-video-thumbnail",
    label: "Thumbnail beauty",
    group: "Sự kiện và cuộc sống",
    ratio: "16:9",
    image: require('../../../../assets/images/ai-studio/sample-beauty-thumbnail.jpg'),
    prompt: "Tạo ảnh thumbnail chuyên nghiệp cho video YouTube, TikTok hoặc Reels về chủ đề beauty. Gương mặt biểu cảm tự tin rạng rỡ, màu tươi sáng tương phản cao, phong cách hiện đại năng động và dễ hiểu khi thu nhỏ.",
  },
  {
    id: "finance-article-thumbnail",
    label: "Ảnh bài báo tài chính",
    group: "Sự kiện và cuộc sống",
    ratio: "16:9",
    image: require('../../../../assets/images/ai-studio/sample-finance-news.jpg'),
    prompt: "Tạo hình thumbnail nổi bật cho bài báo với chủ đề tài chính. Chủ thể là nhân vật tại bàn làm việc với laptop, biểu đồ tăng trưởng, tông xanh tài chính hiện đại, ánh sáng tự nhiên chuyên nghiệp và gợi tò mò.",
  },
  {
    id: "before-after",
    label: "Before – After",
    group: "Sự kiện và cuộc sống",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-before-after.jpg'),
    prompt: "Tạo một ảnh ghép Before – After đặt cạnh nhau, dùng cùng một nhân vật để thể hiện thay đổi sau khi dùng sản phẩm [tên sản phẩm hoặc ảnh đính kèm]. Bên Before đơn giản và trầm hơn, bên After tươi sáng, tự tin và tích cực, sản phẩm xuất hiện tự nhiên.",
  },

  // --- 3. Truyền thông và quảng bá ---
  {
    id: "brand-identity-kit",
    label: "Bộ nhận diện thương hiệu",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-brand-identity.jpg'),
    prompt: "Tạo bộ hình ảnh nhận diện thương hiệu cho công ty [tên thương hiệu & lĩnh vực hoạt động], bao gồm logo tối giản hiện đại, bảng màu chủ đạo, bộ icon đồ họa, chất liệu nền tinh tế và mockup ứng dụng bao bì đồng nhất chuyên nghiệp.",
  },
  {
    id: "social-product-ad",
    label: "Quảng cáo mạng xã hội",
    group: "Truyền thông và quảng bá",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-social-product.jpg'),
    prompt: "Tạo hình quảng cáo cho bài đăng mạng xã hội về sản phẩm [tên sản phẩm]. Kích thước vuông 1:1 phù hợp Facebook Ads và Instagram Feed, tông màu nổi bật, nhân vật tương tác tự nhiên với sản phẩm, phong cách năng động tươi mới.",
  },
  {
    id: "mobile-app-ad",
    label: "Quảng cáo ứng dụng",
    group: "Truyền thông và quảng bá",
    ratio: "16:9",
    image: require('../../../../assets/images/ai-studio/sample-mobile-app.jpg'),
    prompt: "Tạo ảnh quảng cáo cho ứng dụng di động [tên app]. Smartphone hiển thị giao diện ứng dụng rõ nét có tay người dùng tương tác, ánh sáng tập trung, nền mờ tông xanh công nghệ hiện đại, thêm icon 3D và slogan ngắn 2–4 từ.",
  },
  {
    id: "corporate-report",
    label: "Minh họa báo cáo",
    group: "Truyền thông và quảng bá",
    ratio: "16:9",
    image: require('../../../../assets/images/ai-studio/sample-corporate-report.jpg'),
    prompt: "Thiết kế hình minh họa doanh nghiệp cho [báo cáo], thể hiện phát triển, thành tựu hoặc đội ngũ nhân viên. Phong cách chuyên nghiệp hiện đại, biểu đồ và mũi tên tăng trưởng rõ ràng, truyền tải sự tin cậy và bền vững.",
  },
  {
    id: "product-packaging",
    label: "Bao bì sản phẩm",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-product-packaging.jpg'),
    prompt: "Tạo hình ảnh bao bì sản phẩm chuyên nghiệp cho [tên sản phẩm]. Góc phối cảnh trên nền studio sạch, thể hiện rõ chất liệu giấy kraft, thủy tinh hoặc nhôm với ánh sáng tự nhiên và phản chiếu nhẹ, bố cục sang trọng hiện đại.",
  },
  {
    id: "ecommerce-product",
    label: "Ảnh sản phẩm eCommerce",
    group: "Truyền thông và quảng bá",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-ecommerce.jpg'),
    prompt: "Tạo ảnh sản phẩm eCommerce chuyên nghiệp cho [tên sản phẩm]. Góc chụp chính diện hoặc 45 độ trên nền trắng tinh khiết hoặc gradient nhẹ, ánh sáng đều studio tối giản, tỷ lệ vuông 1:1 phù hợp sàn thương mại điện tử.",
  },
  {
    id: "product-ad-poster",
    label: "Poster quảng cáo sản phẩm",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-product-poster.jpg'),
    prompt: "Tạo poster quảng cáo [sản phẩm] gây ấn tượng thị giác mạnh. Sản phẩm chính nổi bật ở trung tâm, ánh sáng tập trung, thêm hiệu ứng đồ họa như ánh sáng, giọt nước hoặc khói mờ cùng tiêu đề ngắn gọn tương phản cao.",
  },
  {
    id: "ad",
    label: "Quảng cáo",
    group: "Truyền thông và quảng bá",
    ratio: "1:1",
    image: require('../../../../assets/images/ai-studio/sample-ad.jpg'),
    prompt: "Nội dung: [Mô tả sản phẩm cần quảng cáo.]\n\nDựng ảnh quảng cáo sản phẩm kiểu studio. Đặt sản phẩm lớn ở giữa nghiêng nhẹ, nền chuyển sắc theo màu chủ đạo, ánh viền rõ, bóng đổ và phản xạ chân thực cùng đạo cụ gợi thành phần.",
  },
  {
    id: "igen-founder-freedom",
    label: "Bài đăng truyền cảm hứng",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-igen-freedom.jpg'),
    prompt: "Tạo poster dọc truyền cảm hứng cho bài đăng [chủ đề hoặc thông điệp]. Nhân vật chính mặc trang phục thanh lịch trong không gian đô thị hiện đại, chụp góc thấp tự tin, chừa khoảng trời cho câu chữ nhiều cấp và từ khóa nhấn màu thương hiệu.",
  },
  {
    id: "igen-free-boss-ad",
    label: "Bài đăng siêu thực hài hước",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-igen-free-boss.jpg'),
    prompt: "Tạo poster dọc cho bài đăng quảng cáo [thương hiệu hoặc thông điệp] theo ý tưởng siêu thực hài hước. Nhân vật công sở ngồi thư thái ở trung tâm, góc máy thấp nổi bật trên không gian làm việc thu nhỏ, chừa vùng trên cho tiêu đề hai cấp.",
  },
  {
    id: "igen-erp-voice-ad",
    label: "Bài đăng tính năng sản phẩm",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-igen-voice-erp.jpg'),
    prompt: "Tạo poster dọc quảng cáo [sản phẩm hoặc dịch vụ] theo phong cách ảnh chụp vui nhộn pha đồ họa. Nhân viên văn phòng tương tác với thiết bị ở trung tâm, xung quanh có các thẻ tính năng nổi nhẹ kèm icon đơn giản và headline lớn phía trên.",
  },
  {
    id: "ai-video-editor-cover",
    label: "Bài đăng hỏi đáp AI",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-ai-video-editor.jpg'),
    prompt: "Tạo ảnh bìa dọc cho bài đăng mạng xã hội về [chủ đề hoặc tính năng]. Góc chụp từ trên cao bằng ống kính góc rộng, nhân vật trẻ nhìn thẳng máy ảnh ở nửa dưới, nửa trên dành cho tiêu đề lớn trên nền sáng tương phản cao.",
  },
  {
    id: "top-five-ai-slides",
    label: "Bài đăng danh sách Top",
    group: "Truyền thông và quảng bá",
    ratio: "3:4",
    image: require('../../../../assets/images/ai-studio/sample-ai-top-five.jpg'),
    prompt: "Tạo poster dọc cho bài đăng dạng danh sách “TOP [số lượng] [chủ đề]”. Nền màu thương hiệu tươi sáng, tiêu đề sans-serif trắng rất lớn ở nửa trái, bên phải là nhân vật chụp góc rộng cầm kính lúp vui nhộn, ánh sáng studio sáng.",
  },
] as const;
