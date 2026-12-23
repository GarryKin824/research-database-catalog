// Local test fixtures. No model request is made.
const design={question:'厦门岛内和岛外的常住人口增速有何差异？',unit:'厦门六区按岛内外加总，每行对应一个年份。',method:'用同一年鉴的六区常住人口，比较岛内和岛外从 2010 到 2025 年的累计增幅。',variables:[{name:'常住人口',measure:'按行政区记录年末常住人口，单位为万人。',terms:['厦门统计年鉴','常住人口']},{name:'岛内外分组',measure:'思明和湖里归为岛内，其他四区归为岛外。',terms:['厦门人口']}],steps:['核对六区口径是否发生变动。','分组求和，比较累计增幅。'],limitation:'常住人口不等于户籍人口。',fallback:'缺测时改用各区共同有记录的年份。',request:{dataset:'xiamen',measure:'island_pop',start:2010,end:2025}};
const reviewed={use_data:true,sources:['xm-book','xm-book'],method:'把六区按岛内外分成两组，分别比较常住人口累计增幅和净增人数。',steps:['从年鉴表 1-4-1 提取各区逐年常住人口，核对全市合计。','将思明、湖里加总为岛内，其余四区加总为岛外。','以 2010 年为基期计算两组累计增幅，再比较净增人数。'],limitation:'区级数字经四舍五入，合计可能有尾差。人口增量不能直接解释成迁入人数。',fallback:'若分区统计口径发生变化，缩小到同一口径的共同年份。'};

module.exports={design,reviewed};
