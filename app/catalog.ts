export const catalog = [
  {sku:"cove", name:"浅湾三人沙发", group:"家具", color:"焦糖棕", material:"绒面织物 · 白蜡木", dims:"212 × 87 × 78 cm", price:4280, img:"1578500494198-246f612d3b3d", text:"宽座深和两只独立靠包，适合盘腿坐着看书。低矮的木脚给扫地机留出空间。"},
  {sku:"arc", name:"弧背休闲椅", group:"家具", color:"燕麦色", material:"混纺面料 · 旋转钢脚", dims:"64 × 68 × 76 cm", price:1280, img:"1580480055273-228ff5388ef8", text:"靠背与坐垫由一道弧线连起。轻轻转动座椅，就能从书桌转向窗外。"},
  {sku:"bell", name:"暮色餐吊灯", group:"灯具", color:"古铜色", material:"拉丝金属 · 单盏", dims:"Ø 28 × 34 cm", price:680, img:"1540932239986-30128078f3c5", text:"钟形灯罩把光聚在桌面上方。单盏适合小圆桌，长桌可并排悬挂。图片为组合陈列，按单盏出售。"},
  {sku:"vase", name:"圆腹陶花器", group:"器物", color:"米白色", material:"陶土 · 哑光釉", dims:"Ø 19 × 24 cm", price:260, img:"1612196808214-b8e1d6145a8c", text:"小口稳稳托住一两枝鲜花。素色釉面在窗边的光里显出细微的颗粒。"},
  {sku:"reed", name:"苔绿餐椅", group:"家具", color:"橄榄绿", material:"短绒布 · 榉木", dims:"49 × 53 × 80 cm", price:860, img:"1598300056393-4aac492f4344", text:"木腿微微向外展开，包覆式靠背支撑腰侧。与原木餐桌搭配，适合长时间围坐。"},
  {sku:"stem", name:"折线阅读灯", group:"灯具", color:"石墨灰", material:"喷粉钢 · 可调灯头", dims:"28 × 40 × 138 cm", price:590, img:"1507473885765-e6ed057f782c", text:"转动灯头，把光线落在书页上。纤细灯杆可以贴墙安放，给沙发边留出过道。"},
  {sku:"pear", name:"一枝双瓶", group:"器物", color:"瓷白色", material:"高温白瓷 · 一对", dims:"高 18 / 23 cm", price:198, img:"1490312278390-ab64016e0aa9", text:"高低两只细口花瓶，成对放在窗台，或分开放在床头和餐桌。"},
  {sku:"pine", name:"松林双人沙发", group:"家具", color:"松针绿", material:"天鹅绒 · 实木框架", dims:"188 × 83 × 76 cm", price:3680, img:"1555041469-a586c61ea9bc", text:"两侧圆柱靠枕可以取下。直线轮廓与柔软绒面，适合紧凑的客厅。"}
];

export function photo(item: typeof catalog[number], hero = false) {
  return "https://images.unsplash.com/photo-" + item.img + (hero
    ? "?w=1600&h=880&fit=crop&fm=jpg&q=84" : "?w=780&h=840&fit=crop&fm=jpg&q=83");
}
