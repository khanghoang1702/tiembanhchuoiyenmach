// Hướng dẫn ngắn cho từng tab, hiện khi bấm nút "?" cạnh tiêu đề (PageHeader help).
// Viết cho chủ tiệm: lời thường, không thuật ngữ kế toán/kỹ thuật.

function Steps({ items }: { items: React.ReactNode[] }) {
  return (
    <ul className="list-disc space-y-1.5 pl-5">
      {items.map((t, i) => (
        <li key={i}>{t}</li>
      ))}
    </ul>
  );
}

export const HELP = {
  home: (
    <Steps
      items={[
        "Tóm tắt hôm nay: số đơn, số ổ đã bán, doanh thu bánh và lãi.",
        "Đơn chuyển khoản khách chưa trả và nguyên liệu sắp hết hiện ở đây.",
        <>Bấm <b>+ Bán</b> để lên đơn mới.</>,
      ]}
    />
  ),
  sell: (
    <Steps
      items={[
        "Chọn số ổ mỗi vị. Một ổ Cacao + một ổ Truyền thống tự tính giá combo; hai ổ cùng vị tính giá lẻ.",
        "Bánh tặng: không thu tiền nhưng vẫn trừ nguyên liệu và hộp.",
        "Đơn này kèm gì: chọn số túi, muỗng đưa khách, hoặc tick “Không kèm gì”. App trừ kho và tính vào giá vốn.",
        "Nhập tên khách để nội dung chuyển khoản có tên, ngày và mã đơn, ví dụ Khang_29/12 000123.",
        "Ship: chọn gói ship (chi phí mỗi chuyến tự trừ vào lãi) hoặc tự nhập; phí ship thu khách ghi riêng.",
        <><b>Chuyển khoản</b>: chốt xong app hiện mã QR để gửi khách. <b>Tiền mặt</b>: ghi đã thu luôn.</>,
        "Thiếu nguyên liệu, hộp, túi hoặc muỗng thì app báo thiếu gì và không tạo đơn.",
      ]}
    />
  ),
  orders: (
    <Steps
      items={[
        "Danh sách đơn theo ngày. Bấm một đơn để xem chi tiết, tiền vốn và lãi.",
        "Đơn chuyển khoản chưa trả: mở đơn để copy mã QR gửi khách, hoặc tạo mã mới nếu mã cũ hết hạn.",
        <>Khách báo đã chuyển mà app chưa cập nhật: bấm <b>Kiểm tra lại</b>.</>,
        "Hủy đơn: nguyên liệu, hộp, túi, muỗng được trả lại kho.",
        "Giá trong đơn đã chốt lúc bán; sửa giá hay công thức sau này không làm đổi đơn cũ.",
      ]}
    />
  ),
  stock: (
    <Steps
      items={[
        "Còn bao nhiêu nguyên liệu, hộp, túi và giá trị hàng trong kho.",
        "Hàng nhập trước được dùng trước, nên mỗi ổ bánh tính đúng giá của lần mua đó.",
        "Bấm một dòng để xem còn hàng của những lần nhập nào và lịch sử ra vào.",
        <>Muốn thêm hàng: vào <b>Đi chợ</b>.</>,
      ]}
    />
  ),
  purchases: (
    <Steps
      items={[
        "Mỗi lần đi chợ nhập một phiếu: món gì, bao nhiêu, tổng tiền.",
        "Mỗi lần nhập giữ giá riêng. Giá lên xuống không làm sai giá vốn của bánh đã làm từ hàng cũ.",
        "Nhập nhầm thì sửa hoặc xóa được, miễn hàng đó chưa dùng cho đơn nào.",
      ]}
    />
  ),
  ingredients: (
    <Steps
      items={[
        "Danh sách nguyên liệu và bao bì (hộp, túi, muỗng) cùng đơn vị tính.",
        "Bao bì có trong công thức (hộp) trừ theo từng ổ. Bao bì không có trong công thức (túi, muỗng) sẽ hiện ở trang Bán để chọn theo đơn.",
        "Đặt mức báo sắp hết để app nhắc khi còn ít.",
        <>Không dùng nữa thì bỏ tick <b>Đang dùng</b> thay vì xóa, để đơn cũ vẫn xem được.</>,
      ]}
    />
  ),
  recipes: (
    <Steps
      items={[
        "Công thức cho một ổ của mỗi vị: cần bao nhiêu từng nguyên liệu.",
        "Đổi công thức thì thêm phiên bản mới với ngày áp dụng; đơn trước ngày đó vẫn dùng công thức cũ.",
        "Bảng giá vốn tính theo hàng đang có trong kho, để biết mỗi ổ lãi khoảng bao nhiêu.",
        "Giá bán lẻ và giá combo đặt ở đây.",
      ]}
    />
  ),
  equipment: (
    <Steps
      items={[
        "Thiết bị đã mua (lò, máy trộn, khuôn...): ngày mua, giá mua, dùng được bao nhiêu tháng.",
        "Mỗi tháng thiết bị “hao” một phần giá mua: giá mua chia số tháng. App cộng dồn và cho biết còn lại bao nhiêu.",
        <>Đặt <b>số ổ dự kiến bán mỗi tháng</b>: phần hao tháng được chia đều vào từng ổ và cộng vào giá vốn lúc chốt đơn.</>,
        "Thiết bị bán đi hoặc hỏng: ghi ngày thanh lý, từ ngày đó không tính vào giá bánh nữa.",
      ]}
    />
  ),
  payments: (
    <Steps
      items={[
        <><b>Cần xử lý</b>: đơn chuyển khoản chưa trả, đơn đã hủy mà khách đã chuyển (cần trả lại tiền).</>,
        <><b>Tiền vào chưa khớp đơn</b>: khách chuyển nhưng app không tìm thấy đơn; xem nội dung để tự đối chiếu.</>,
        <><b>Tiền vào gần đây</b>: các khoản đã nhận, tự động hoặc ghi tay.</>,
      ]}
    />
  ),
  settings: (
    <Steps
      items={[
        "Các gói ship (giá gói, số chuyến) để tính chi phí ship mỗi đơn.",
        "Thanh toán: đăng ký nhận báo tiền từ payOS và chọn mã QR dùng được bao lâu.",
        <>Bấm <b>Bật thông báo trên máy này</b> để điện thoại/máy tính báo khi khách chuyển tiền.</>,
      ]}
    />
  ),
} satisfies Record<string, React.ReactNode>;
