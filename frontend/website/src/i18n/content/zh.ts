import type { PageContent } from "../types";

const content: PageContent = {
  home: {
    title: "Opseron — 一体化平台：ERP、CRM、MRP 与 HRM",
    description:
      "Opseron 在单一平台上整合 ERP、CRM、MRP、HRM、SCM 与 BI。报价自动变成订单，订单自动变成发票。24 小时内上线，价格定位中型企业。",
    ogTitle: "所有业务，一套系统。",
    ogDesc:
      "CRM、ERP、MRP、HRM 与 BI 共享同一数据模型。零重复录入。24 小时内上线。",
    hero: {
      kicker: "企业操作系统",
      titleA: "所有业务，",
      titleEm: "一套",
      titleB: "系统。",
      sub: "Opseron 在单一平台上整合 CRM、ERP、MRP、HRM、SCM 与 BI——报价变成订单、订单变成发票，任何数据都不需要录入两次。",
      ctas: [
        { label: "预约演示", href: "/contact" },
        { label: "探索平台", href: "/platform" },
      ],
      note: "无需信用卡。24 小时内完成部署。",
      trust: [
        "24 小时内上线",
        "总拥有成本仅为传统套件的 1/5",
        "6 种语言 · 完整 RTL 支持",
        "AI 原生核心",
      ],
    },
    console: {
      caption: "图 01 — 实时运营控制台",
      label: "运营控制台",
      statusLabel: "所有系统",
      statusValue: "状态正常",
      healthLabel: "套件健康度",
      healthValue: "98.4%",
      colLead: "线索",
      colPipeline: "管道",
      colDelivered: "已交付",
      kpiOrders: "今日订单",
      kpiRevenue: "营收（年初至今）",
      kpiWip: "生产工单",
      kpiSlots: "产能",
      feedTitle: "事件流 — 所有模块，一条管道",
      feed: [
        { time: "09:41", text: "报价 Q-2041 接受 · 订单已创建 · 库存已预留" },
        { time: "09:52", text: "工单 WO-1042 完成 · 成品已入账至 WH-01" },
        { time: "10:07", text: "订单 OR-883 已发货 · 发票已生成 · 已计税" },
        { time: "10:19", text: "发票 INV-521 已收款 · 已过账 · 已对账" },
        { time: "10:33", text: "库存预警：SKU TEX-2201 低于再订货点 · 已起草采购单" },
      ],
    },
    ticker: [
      "CRM", "ERP", "MRP", "HRM", "SCM", "BI", "CPQ", "财务",
      "服务台", "采购", "制造", "项目",
    ],
    problem: {
      label: "01 — 碎片化的代价",
      titleA: "八到十二个工具，",
      titleEm: "零",
      titleB: "个连接的桥梁。",
      lede: "多数公司靠拼凑运行：一套财务软件、一个 CRM、一个 HR 工具，外加众多电子表格把它们粘在一起。数据靠手工复制，决策依赖过时的数字，每一份订阅悄悄增加成本。",
      items: [
        {
          title: "数据困在孤岛里",
          desc: "CRM 里是一个版本的客户，账本里是另一个，库存又是第三个。没有人看清全貌。",
        },
        {
          title: "每样东西都要录入两次",
          desc: "同一份报价变成订单、再变成发票、再变成日记账分录——每一次都由人重新输入。",
        },
        {
          title: "决策基于过时数字",
          desc: "报告在月底用 Excel 拼装。等到做完，它们描述的是上个月。",
        },
        {
          title: "订阅费层层加码",
          desc: "八到十二个工具比一套完整套件更贵——还没算上那些「勉强能用」的集成。",
        },
      ],
      stats: [
        { value: "8–12", label: "个工具被一个平台取代" },
        { value: "40%", label: "的运营时间浪费在重复录入" },
        { value: "5×", label: "比传统企业套件更便宜" },
        { value: "<24h", label: "从购买到开出第一张发票" },
      ],
    },
    chain: {
      label: "02 — 设计上就相通",
      titleA: "接受报价，",
      titleEm: "其余一切",
      titleB: "自动跟随。",
      lede: "Opseron 是一个数据模型外加一个事件总线。某个模块发生一件事，其余所有模块立刻知晓——没有同步任务、没有中间件、没有重复录入。",
      steps: [
        {
          title: "报价已接受",
          desc: "订单创建、库存预留，销售管道自动更新。",
          auto: "自动",
        },
        {
          title: "订单已交付",
          desc: "按正确税则生成发票，库存同一瞬间扣减。",
          auto: "自动",
        },
        {
          title: "发票已收款",
          desc: "日记账分录过账、银行对账开始、客户健康状况更新。",
          auto: "自动",
        },
        {
          title: "合同续约",
          desc: "循环计费继续、SLA 复位、客户团队收到提醒。",
          auto: "自动",
        },
      ],
      footer: "无需配置集成，无需维护脚本。链条本身就是平台。",
    },
    modules: {
      label: "03 — 二十四个模块，一个数据模型",
      titleA: "一个平台，",
      titleEm: "完整",
      titleB: "系统。",
      lede: "每个模块共享同一批客户、产品、团队与事件。这正是「一堆工具」与「企业操作系统」之间的区别。",
      cta: { label: "查看全部功能", href: "/features" },
    },
    dark: {
      label: "04 — 默认实时",
      titleA: "反应以",
      titleEm: "毫秒",
      titleB: "计，而不是隔夜。",
      lede: "现代企业不等待夜间批处理。Opseron 核心就是事件驱动——每个变化立即对每个需要的人可见。",
      cards: [
        {
          num: "01",
          title: "AI 助手",
          desc: "一个住进你数据里的助手。它会标记将要流失的客户、三周后断货的 SKU、无法赢单的机会。",
          bullets: ["跨模块预测性预警", "起草邮件、提案、摘要", "接入 5 家 AI 服务商"],
        },
        {
          num: "02",
          title: "工作流自动化",
          desc: "无代码规则自动处理跟进：拖欠发票自动催收、低库存自动补货、SLA 违约自动升级——由系统完成，而不是靠人。",
          bullets: ["可视化搭建，零代码", "任意事件触发", "完整执行历史"],
        },
        {
          num: "03",
          title: "事件驱动核心",
          desc: "底层基于 Kafka 与 WebSocket。两人同时编辑同一条记录会实时检测；每个用户无需刷新即可看到变化。",
          bullets: ["实时通知", "冲突检测与解决", "每项操作的事件审计"],
        },
      ],
    },
    why: {
      label: "05 — 算笔账",
      titleA: "企业级品质，",
      titleEm: "中型企业",
      titleB: "价格。",
      lede: "传统套件按模块报价。Opseron 按平台报价。以下是每用户每月与在位厂商套件的对比。",
      table: {
        head: ["平台", "价格 / 用户 / 月", "完整套件", "上线周期"],
        rows: [
          { name: "Opseron", price: "Undefined", suite: "是", deploy: "< 24h", highlight: true },
          { name: "Odoo Standard", price: "$31", suite: "部分", deploy: "1–4 周" },
          { name: "HubSpot Sales Pro", price: "$100", suite: "仅 CRM", deploy: "数天" },
          { name: "Microsoft Dynamics", price: "$110", suite: "是", deploy: "2–6 个月" },
          { name: "SAP S/4HANA Cloud", price: "$150–180", suite: "是", deploy: "6–18 个月" },
          { name: "Salesforce Enterprise", price: "$165", suite: "仅 CRM", deploy: "2–6 个月" },
        ],
      },
      note: "以上为同类中型企业版本每用户每月的公开牌价。实际情况或有出入——通常对我们更有利。",
    },
    blog: {
      label: "06 — 来自期刊",
      title: "关于经营一家公司的笔记。",
      viewAll: "全部文章",
    },
    cta: {
      kicker: "随时可用",
      titleA: "用",
      titleEm: "一套",
      titleB: "系统运营整个公司。",
      sub: "30 分钟演示，用你自己的数据。满意后 24 小时内部署上线。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "联系销售", href: "/contact" },
    },
  },

  platform: {
    title: "平台 — 统一数据，实时核心 | Opseron",
    description:
      "Opseron 是一个数据模型外加一个事件总线：CRM、ERP、MRP、HRM 与 BI 在同一个平台上实时共享客户、产品与事件。",
    ogTitle: "一个数据模型，事件驱动核心。",
    ogDesc:
      "每个模块共享同一批客户、产品、团队与事件——实时共享。",
    hero: {
      kicker: "平台",
      titleA: "不是一堆工具，",
      titleEm: "而是公司的",
      titleB: "操作系统。",
      sub: "Opseron 是一个数据模型外加一个事件总线。任何一个模块发生的事，其余所有模块立刻知晓。",
      ctas: [
        { label: "预约演示", href: "/contact" },
        { label: "查看功能", href: "/features" },
      ],
    },
    pillars: {
      label: "四大原则",
      title: "按运营真实的样子构建",
      lede: "每一个架构决策都归结为同一个问题：它是在消除重复录入，还是在增加重复录入？",
      items: [
        {
          title: "单一数据模型",
          desc: "客户、产品、团队与文档被定义一次，处处共享。没有重复主数据，无需对账。",
        },
        {
          title: "事件驱动核心",
          desc: "类型化事件总线连接每个模块。动作自动级联——报价到订单、到发票、到分录。",
        },
        {
          title: "默认实时",
          desc: "每一项变化实时流式推送给需要的人。冲突检测是实时的。报告描述的是当下，而不是上个月。",
        },
        {
          title: "处处开放",
          desc: "完整的 REST API、Webhook 与插件系统。数据属于你——可导出一切、可集成一切。",
        },
      ],
    },
    arch: {
      label: "如何拼装在一起",
      titleA: "四层架构，",
      titleEm: "一个",
      titleB: "真相来源。",
      lede: "从浏览器到数据库，每一层都经过设计，确保数据只写入一次、处处可信。",
      layers: [
        {
          title: "应用层",
          desc: "二十四个模块——CRM、财务、MRP、HR、项目、客服等——共享同一界面与同一权限模型。",
        },
        {
          title: "服务层",
          desc: "模块化服务，网关后提供单一公共 API。每个领域拥有自己的数据；每次调用都经过权限校验与审计。",
        },
        {
          title: "数据与事件层",
          desc: "单一关系模型，领域之间由事件总线连接。Kafka 流支撑通知、分析与自动化。",
        },
        {
          title: "基础设施层",
          desc: "跑在你的云或我们的云上，选择你所在的地区。备份、监控与安全更新由平台负责。",
        },
      ],
    },
    realtime: {
      label: "事件总线",
      title: "万事万物彼此相连",
      lede: "报价被接受，订单随之创建；发货了，生成发票；收款了，产生分录。没有脚本、没有批处理、没有手工交接。",
      bullets: [
        "报价接受 → 订单 + 库存预留",
        "订单交付 → 发票 + 库存扣减",
        "发票收款 → 分录 + 对账",
        "员工入职 → HR 记录 + 发薪资格",
        "SLA 违约 → 升级 + 通知",
      ],
    },
    modules: {
      label: "模块",
      title: "二十四个模块，一套系统。",
      lede: "每一个单看都很扎实。合在一起，软件与操作系统之间的差别就在这里。",
      cta: { label: "查看全部功能", href: "/features" },
    },
    global: {
      label: "为全球而生",
      title: "你的公司，用你的语言",
      lede: "Opseron 内置六种界面语言、完整的从右到左支持、多币种与多实体——一个平台可以支撑横跨三大洲的集团。",
      items: [
        {
          title: "六种语言，完整 RTL",
          desc: "English、Français、Deutsch、Español、中文与 العربية——包括阿拉伯语完整的从右到左布局。",
        },
        {
          title: "多实体与多分支",
          desc: "在同一实例上运行多个实体，数据完全隔离、报表合并、按分支设定权限。",
        },
        {
          title: "多币种",
          desc: "任意币种交易，可配置汇率、按实体默认值、实时合并。",
        },
        {
          title: "数据驻留由你选择",
          desc: "部署在合规要求的地区。数据属于你——随时以开放格式导出。",
        },
      ],
    },
    cta: {
      kicker: "看它运转",
      titleA: "观看链条",
      titleEm: "实时",
      titleB: "反应。",
      sub: "30 分钟演示，用你自己的场景、你自己的时间表。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "对比价格", href: "/pricing" },
    },
  },

  features: {
    title: "功能 — Opseron 平台的每个模块",
    description:
      "CRM、报价与 CPQ、财务、HR 与发薪、采购与库存、制造（MRP）、项目、客服、AI 与自动化——全部在一个平台内。",
    ogTitle: "二十四个模块，一个平台。",
    ogDesc: "从第一个线索到最后一笔分录——所有业务在一套系统里。",
    hero: {
      kicker: "功能",
      titleA: "每个领域都扎实，",
      titleEm: "统一",
      titleB: "在一套系统里。",
      sub: "每个模块单看都够专业。它们共享同一个数据模型——这正是让整个公司像一个人运转的原因。",
      ctas: [
        { label: "预约演示", href: "/contact" },
        { label: "了解平台", href: "/platform" },
      ],
    },
    groups: [
      {
        id: "crm-sales",
        num: "01",
        title: "CRM 与销售",
        desc: "从第一次接触到签署合同——带着赢单所需的上下文。",
        items: [
          "任意来源获取线索：网页、电话、邮件、活动、社交",
          "带阶段、负责人与按概率加权预测的管道",
          "行为线索评分，告诉你今天该联系谁",
          "地域与团队，基于角色的访问控制",
          "带风险信号的客户健康评分",
          "每个商机下一步最佳行动的 AI 建议",
        ],
      },
      {
        id: "cpq-quotations",
        num: "02",
        title: "报价与 CPQ",
        desc: "几分钟生成专业报价，不离开平台即可审批与签署。",
        items: [
          "带价格、折扣与毛利规则的报价搭建器",
          "可配置阈值的审批工作流",
          "电子签名与报价浏览追踪（谁打开的、何时、何地）",
          "CPQ 规则：包含、排除、推荐",
          "赢单/输单分析：周期与转化率指标",
          "每个修订版本的存档历史",
        ],
      },
      {
        id: "finance",
        num: "03",
        title: "财务与会计",
        desc: "完整账簿，自动与公司其他部门保持同步。",
        items: [
          "带日记账分录的完整会计科目表",
          "客户开票与收款跟进",
          "供应商发票与付款",
          "自动银行对账",
          "自动折旧的固定资产",
          "带实时差异的年度预算",
          "带审批流转的费用报销",
          "可配置汇率的多币种",
          "循环分录与成本/利润中心",
        ],
      },
      {
        id: "hr-payroll",
        num: "04",
        title: "HR 与发薪",
        desc: "从录用通知书到工资单——一份员工档案，没有重复。",
        items: [
          "完整员工档案：合同、职位、上级、历史",
          "带余额与累积规则的请假申请",
          "考勤追踪",
          "含法定缴款与扣款的发薪",
          "工资单生成与员工自助服务",
          "招聘：职位发布、候选人、面试管道",
          "绩效评估与个人目标",
        ],
      },
      {
        id: "procurement-inventory",
        num: "05",
        title: "采购与库存",
        desc: "买得明智、存得聪明、件件可追溯。",
        items: [
          "带审批流转的采购申请",
          "向多家供应商询价并比价",
          "带分批到货追踪的采购订单",
          "多仓库库存，库位精确",
          "批次与序列号可追溯",
          "基于 FIFO 的真实库存成本",
          "需求预测，缺货前预警",
          "按质量、交期与价格评估供应商",
        ],
      },
      {
        id: "mrp-manufacturing",
        num: "06",
        title: "制造（MRP）",
        desc: "从 BOM 到成品：计划、生产与质量控制。",
        items: [
          "含损耗、良率与替代料的物料清单",
          "带完整生命周期与状态历史的生产工单",
          "跨工作中心与日历的产能规划",
          "由客户订单驱动的物料需求",
          "带检验计划、NCR 与 CAPA 的质量控制",
          "生产成本：物料、人工与制造费用",
          "完成时自动扣减库存、产成品入库",
        ],
      },
      {
        id: "projects-services",
        num: "07",
        title: "项目与服务",
        desc: "按预算准时交付——并知道真实的毛利。",
        items: [
          "带里程碑、任务与依赖的项目",
          "按成员和任务的工时追踪",
          "实际 vs 计划成本预算",
          "按项目、客户或服务线核算盈利能力",
          "赢单商机自动转化为项目",
          "跨项目组合的资源规划",
        ],
      },
      {
        id: "support-knowledge",
        num: "08",
        title: "客服与知识库",
        desc: "快速解决、自动升级、让客户自助。",
        items: [
          "带优先级与 SLA 监控的工单",
          "带违约检测的自动升级",
          "客户门户：无需账户即可提交与跟踪",
          "带智能搜索的内部与外部知识库",
          "推荐文章以加速解决工单",
          "SLA 分析与首次响应指标",
        ],
      },
      {
        id: "marketing",
        num: "09",
        title: "营销",
        desc: "为管道供血的营销活动——用数据说话，不靠猜。",
        items: [
          "带打开、点击与退订追踪的邮件营销",
          "为你挑选更佳文案的 A/B 测试",
          "基于行为与画像的自动化线索评分",
          "自动化序列：在正确的日子发出正确的邮件",
          "合规所需的抑制列表",
          "多渠道归因报告",
        ],
      },
      {
        id: "ai-automation",
        num: "10",
        title: "AI 与自动化",
        desc: "平台负责跟进，团队负责判断。",
        items: [
          "覆盖每个模块的 AI 助手，提供 5 家服务商选项",
          "主动预警：流失风险、缺货、低概率赢单",
          "无代码工作流搭建器，任意事件触发",
          "每项自动化的完整执行历史",
          "邮件、提案与摘要起草",
          "异常检测与白话解释",
        ],
      },
      {
        id: "compliance-security",
        num: "11",
        title: "合规与安全",
        desc: "可证明的喝数据保护，默认审计。",
        items: [
          "覆盖每个模块与每条记录的基于角色的访问",
          "按实体与分支的行级隔离",
          "防篡改的不可变审计日志",
          "CNDP Loi 09-08 与 GDPR 就绪的数据保护",
          "传输与静态加密",
          "随时以开放格式导出数据",
        ],
      },
      {
        id: "analytics-reports",
        num: "12",
        title: "分析与 BI",
        desc: "描述当下的仪表盘——默认跨模块。",
        items: [
          "按部门的实时仪表盘",
          "跨模块盈利分析：销售 + 项目 + 客服 + 成本",
          "覆盖销售、财务、生产与客服的 KPI 库",
          "所有报告支持 PDF 与 Excel 导出",
          "按角色定制仪表盘",
          "可按工作区组合的小组件",
        ],
      },
    ],
    cta: {
      kicker: "用你的数据看看",
      titleA: "每个功能",
      titleEm: "合在一起",
      titleB: "才更好。",
      sub: "在 30 分钟演示里看看模块如何作为一套系统协同。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "对比价格", href: "/pricing" },
    },
  },

  pricing: {
    title: "定价 — 完整套件，一个平台 | Opseron",
    description:
      "企业级 ERP、CRM、MRP 与 HRM。无按模块加价。24 小时内上线。",
    ogTitle: "企业级品质，一个平台。",
    ogDesc: "完整套件，无按模块加价。",
    hero: {
      kicker: "定价",
      titleA: "一个平台，",
      titleEm: "一个",
      titleB: "公平的价格。",
      sub: "没有按模块的价目表，没有按功能的加价。按用户付费，得到整个平台。",
      ctas: [
        { label: "预约演示", href: "/contact" },
        { label: "联系销售", href: "/contact" },
      ],
      note: "所有价格均为美元、每用户每月。年付。免费上线支持。",
    },
    tiers: [
      {
        name: "Essentials",
        price: "Undefined",
        unit: "每用户 / 月",
        tagline: "适合需要在一个地方搞定财务、库存与 HR 的团队。",
        features: [
          "财务与会计",
          "库存与采购",
          "HR 档案与请假",
          "仪表盘与报告",
          "邮件支持",
        ],
        cta: { label: "预约演示", href: "/contact", variant: "ghost" },
      },
      {
        name: "Growth",
        price: "Undefined",
        unit: "每用户 / 月",
        tagline: "完整套件。所有模块、一套系统。默认选择。",
        features: [
          "Essentials 的全部功能",
          "CRM、报价与营销",
          "制造（MRP）与项目",
          "客服台与知识库",
          "AI 助手与工作流自动化",
          "API、webhook 与集成",
          "优先支持",
        ],
        cta: { label: "预约演示", href: "/contact" },
        featured: true,
      },
      {
        name: "Enterprise",
        price: "定制",
        unit: "年度协议",
        tagline: "面向有特殊需求的集团与受监管行业。",
        features: [
          "Growth 的全部功能",
          "多实体合并",
          "数据驻留于你选择的地区",
          "定制集成与插件",
          "专属支持与 SLA",
          "本地部署选项",
        ],
        cta: { label: "联系销售", href: "/contact", variant: "ghost" },
      },
    ],
    compare: {
      label: "对比",
      title: "你实际付的钱",
      lede: "同类中型企业版本的公开牌价，每用户每月。",
      head: ["平台", "价格 / 用户 / 月", "完整套件", "上线周期", "AI 原生"],
      rows: [
        ["Opseron", "Undefined", "是", "< 24h", "是"],
        ["Odoo Standard", "$31", "部分", "1–4 周", "否"],
        ["HubSpot Sales Pro", "$100", "仅 CRM", "数天", "部分"],
        ["Microsoft Dynamics", "$110", "是", "2–6 个月", "部分"],
        ["SAP S/4HANA Cloud", "$150–180", "是", "6–18 个月", "部分"],
        ["Salesforce Enterprise", "$165", "仅 CRM", "2–6 个月", "部分"],
      ],
    },
    questions: {
      label: "常见问题",
      title: "签合同前都会被问到",
      items: [
        {
          q: "有免费试用吗？",
          a: "有。预约演示，我们当天就用你自己的场景搭好沙盒。时长由你定；多数团队两周内完成验证。",
        },
        {
          q: "部署到底有多快？",
          a: "标准部署 24 小时以内上线——含数据导入、用户、权限与培训。复杂迁移耗时更长，我们会与你一起规划。",
        },
        {
          q: "能迁移我们现有的数据吗？",
          a: "能。我们从 Excel、CSV 及常见格式导入，并为其他 ERP 与 CRM 系统的数据提供映射工具。",
        },
        {
          q: "我们的数据托管在哪里？",
          a: "在你合规要求的地方。我们在多个地区运营，Enterprise 级别提供客户自选驻留与本地部署选项。",
        },
        {
          q: "模块需要额外付费吗？",
          a: "不需要。每个套餐都包含整个平台。我们按用户而不是按功能定价——增长不应意味着重新谈判合同。",
        },
      ],
    },
    cta: {
      kicker: "零承诺",
      titleA: "从一个",
      titleEm: "演示",
      titleB: "开始。",
      sub: "30 分钟、你的场景、无销售压力。喜欢就 24 小时内上线。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "查看定价常见问题", href: "/pricing#questions" },
    },
  },

  solutions: {
    manufacturing: {
      title: "制造业 ERP 与 MRP | Opseron",
      description:
        "BOM、生产工单、产能规划、质量与追溯——一个同时跑财务、HR 与销售的制造平台。24 小时内上线。",
      ogTitle: "制造，一套系统运转。",
      ogDesc: "MRP、质量、财务与销售——终于走到一起。",
      hero: {
        kicker: "解决方案 — 制造",
        titleA: "从 BOM 到",
        titleEm: "成品，",
        titleB: "一套系统。",
        sub: "根据客户订单规划物料、排程产能、追踪生产工单、控制质量——让同一个平台开票、付款并出报表。",
        ctas: [
          { label: "预约演示", href: "/contact" },
          { label: "查看功能", href: "/features#mrp-manufacturing" },
        ],
      },
      challenges: {
        label: "痛点",
        title: "制造通常在哪些环节出问题",
        lede: "生产数据困在电子表格里、成本困在会计里、销售困在 CRM 里。结果各国都一样。",
        items: [
          {
            title: "物料短缺总是来得突然",
            desc: "没有人把客户订单和库存连起来，所以采购永远是被动反应。",
          },
          {
            title: "产能全靠猜",
            desc: "工作中心在会议和白板上排程，而不是基于真实负载。",
          },
          {
            title: "成本到月底才暴露",
            desc: "等会计结账时，毛利图景已经是错的。",
          },
          {
            title: "质量是一堆纸",
            desc: "不合格项在邮件里追踪，纠正措施不了了之。",
          },
        ],
      },
      how: {
        label: "Opseron 如何帮助你",
        title: "从订单到成本的链条",
        lede: "客户订单一旦确认，物料计划、生产工单与成本核算全部自动响应。",
        items: [
          {
            module: "MRP",
            points: [
              "由真实客户订单计算的物料需求",
              "按工作中心、日历感知的产能规划",
              "带完整生命周期与状态历史的生产工单",
              "生产成本：物料、人工、制造费用",
            ],
          },
          {
            module: "质量",
            points: [
              "工艺路线步骤中的检验计划",
              "带状态工作流的 NCR 与 CAPA",
              "质量指标与缺陷帕累托",
              "按批次与序列号追溯",
            ],
          },
          {
            module: "财务",
            points: [
              "库存成本（FIFO）与变动实时同步",
              "产成品入库自动入账",
              "供应商发票与采购订单匹配",
              "每个产品的真实成本与销售毛利",
            ],
          },
          {
            module: "销售与 CRM",
            points: [
              "下单时检查库存与可承诺量",
              "按产能告知承诺交期",
              "报价无需重复录入即可转成订单",
            ],
          },
        ],
      },
      outcomes: {
        label: "什么将改变",
        title: "上线后的第一个月",
        items: [
          "缺货预警在断货前几周就已到达",
          "工作中心按真实负载排程",
          "产品成本与毛利随时可见",
          "不合格项一路追踪到纠正措施",
          "财务结账时生产数据已在其中",
        ],
      },
      stats: [
        { value: "<24h", label: "跑通 MRP + ERP" },
        { value: "0", label: "生产环节中的电子表格" },
        { value: "5×", label: "低于传统套件的总拥有成本" },
      ],
      other: {
        label: "相关解决方案",
        title: "也许也适合你",
        items: [
          {
            title: "分销与批发",
            desc: "多仓库库存、批次、订单自动转发票。",
            cta: { label: "了解分销", href: "/solutions/distribution" },
          },
          {
            title: "专业服务",
            desc: "面向集成商与咨询公司的项目、工时与盈利。",
            cta: { label: "了解服务", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "车间，见到账本",
        titleA: "让工厂与",
        titleEm: "账本",
        titleB: "跑在一套系统上。",
        sub: "30 分钟演示，看 MRP 链条现场运转。",
        primary: { label: "预约演示", href: "/contact" },
        secondary: { label: "查看价格", href: "/pricing" },
      },
    },

    distribution: {
      title: "分销 ERP — 批发与多仓库 | Opseron",
      description:
        "多仓库库存、采购订单、批次与追溯，外加开票与应收——批发商的一站式平台。24 小时内上线。",
      ogTitle: "分销，告别胶带拼凑。",
      ogDesc: "仓库、订单与发票——一套系统。",
      hero: {
        kicker: "解决方案 — 分销与批发",
        titleA: "很多仓库，",
        titleEm: "一个",
        titleB: "真相来源。",
        sub: "采购申请、询价、采购订单、多仓库库存、批次追溯——以及自动跟随订单的开票。",
        ctas: [
          { label: "预约演示", href: "/contact" },
          { label: "查看功能", href: "/features#procurement-inventory" },
        ],
      },
      challenges: {
        label: "痛点",
        title: "分销通常在哪些环节出问题",
        lede: "库存在一个系统、订单在另一个、会计又在别处。",
        items: [
          {
            title: "仓库之间彼此看不见",
            desc: "库存准确度取决于最后一个更新电子表格的人。",
          },
          {
            title: "订单与发票要录入两次",
            desc: "每张订单靠手工变成发票——随之而来的就是错误。",
          },
          {
            title: "追溯靠纸面记录",
            desc: "事后找一个批次或序列号要花数小时。",
          },
          {
            title: "采购是被动的",
            desc: "再订货点凭感觉，不凭信号。",
          },
        ],
      },
      how: {
        label: "Opseron 如何帮助你",
        title: "采购、库存、销售、开票——一个闭环",
        lede: "每一次变动在同一个事务里更新库存、成本与账簿。",
        items: [
          {
            module: "采购与库存",
            points: [
              "带精确库位的多仓库库存",
              "批次与序列号追溯",
              "再订货点与自动缺货预警",
              "带自动化比价的询价",
            ],
          },
          {
            module: "商务",
            points: [
              "带分批到货追踪的订单",
              "订单到发票，无需重复录入",
              "退货订单干净利落处理",
              "按客户的价目表与阶梯定价",
            ],
          },
          {
            module: "财务",
            points: [
              "客户开票与收款跟进",
              "供应商发票与采购订单匹配",
              "永不偏离账簿的 FIFO 成本",
              "逾期付款自动催收",
            ],
          },
          {
            module: "销售与 CRM",
            points: [
              "带健康评分的客户历史",
              "一键将报价转为订单",
              "地域与团队管道",
            ],
          },
        ],
      },
      outcomes: {
        label: "什么将改变",
        title: "上线后的第一个月",
        items: [
          "库存准确度不再依赖记忆",
          "订单发货时发票自动出现",
          "批次号几秒就能找到，而不是几小时",
          "低库存预警自动触发采购草稿",
          "应收账款自动跟进",
        ],
      },
      stats: [
        { value: "0", label: "订单与发票之间的重复录入" },
        { value: "<24h", label: "跑通分销 ERP" },
        { value: "5×", label: "低于传统套件的总拥有成本" },
      ],
      other: {
        label: "相关解决方案",
        title: "也许也适合你",
        items: [
          {
            title: "制造",
            desc: "面向产销一体企业的 BOM、生产工单与产能。",
            cta: { label: "了解制造", href: "/solutions/manufacturing" },
          },
          {
            title: "零售与电商",
            desc: "门店与线上渠道共用同一库存。",
            cta: { label: "了解零售", href: "/solutions/retail" },
          },
        ],
      },
      cta: {
        kicker: "一个闭环，两头到底",
        titleA: "采购、库存、销售与",
        titleEm: "开票",
        titleB: "在一个闭环里。",
        sub: "30 分钟演示，用你的产品目录。",
        primary: { label: "预约演示", href: "/contact" },
        secondary: { label: "查看价格", href: "/pricing" },
      },
    },

    services: {
      title: "专业服务与咨询 ERP | Opseron",
      description:
        "项目、工时追踪、预算与盈利——外加环绕其间的 CRM、开票与 HR。咨询公司、代理商与集成商的一站式平台。",
      ogTitle: "服务靠项目——和毛利运转。",
      ogDesc: "项目、工时、预算与开票在一套系统里。",
      hero: {
        kicker: "解决方案 — 专业服务",
        titleA: "每个工时、",
        titleEm: "每个毛利，",
        titleB: "都有交代。",
        sub: "带里程碑与预算的项目、供给计费的工时追踪，以及按客户与按合同的盈利能力。",
        ctas: [
          { label: "预约演示", href: "/contact" },
          { label: "查看功能", href: "/features#projects-services" },
        ],
      },
      challenges: {
        label: "痛点",
        title: "服务通常在哪些环节出问题",
        lede: "工作在一个工具里、计费在另一个里，直到年度复盘没人知道真实毛利。",
        items: [
          {
            title: "工时是被收集的，而不是被捕获的",
            desc: "工时表姗姗来迟，还得靠回忆修正。",
          },
          {
            title: "开票是每月一场混战",
            desc: "发票靠笔记和邮件线索拼凑。",
          },
          {
            title: "毛利是谜",
            desc: "成本、工时与收入散落在不同地方。",
          },
          {
            title: "人才与管道互不对话",
            desc: "招聘计划完全无视交付预测。",
          },
        ],
      },
      how: {
        label: "Opseron 如何帮助你",
        title: "从商机到毛利——全程相连",
        lede: "赢单商机变成项目、记录的工时变成发票、成本与收入汇成一个毛利数字。",
        items: [
          {
            module: "项目",
            points: [
              "里程碑、任务与依赖",
              "按任务、成员与项目的工时追踪",
              "实际 vs 计划预算",
              "赢单商机自动转化为项目",
            ],
          },
          {
            module: "财务",
            points: [
              "基于工时表的开票",
              "费用审批与报销",
              "按项目、客户与服务线的盈利",
              "跨境合同的多币种支持",
            ],
          },
          {
            module: "HR",
            points: [
              "按顾问查看利用率",
              "针对项目的请假与休假规划",
              "与交付挂钩的绩效与目标",
            ],
          },
          {
            module: "CRM 与 CPQ",
            points: [
              "带预测的商机管道",
              "按工时与费率定价的报价",
              "维护合同的续约追踪",
            ],
          },
        ],
      },
      outcomes: {
        label: "什么将改变",
        title: "上线后的第一个季度",
        items: [
          "工时录入当周即开票",
          "每个合同的毛利随时可见",
          "利用率驱动人员安排",
          "维护合同按时自动续约",
          "财务几天结账，而不是几周",
        ],
      },
      stats: [
        { value: "1", label: "一套系统管项目、工时与计费" },
        { value: "0", label: "每月开票混战" },
        { value: "5×", label: "低于传统套件的总拥有成本" },
      ],
      other: {
        label: "相关解决方案",
        title: "也许也适合你",
        items: [
          {
            title: "零售与电商",
            desc: "直销与线上销售在同一个平台。",
            cta: { label: "了解零售", href: "/solutions/retail" },
          },
          {
            title: "分销与批发",
            desc: "对接账簿的订单与库存流。",
            cta: { label: "了解分销", href: "/solutions/distribution" },
          },
        ],
      },
      cta: {
        kicker: "工时进，毛利出",
        titleA: "记录工时，",
        titleEm: "掌握",
        titleB: "毛利。",
        sub: "30 分钟演示，看服务链条现场运转。",
        primary: { label: "预约演示", href: "/contact" },
        secondary: { label: "查看价格", href: "/pricing" },
      },
    },

    retail: {
      title: "零售与电商 ERP — 一套库存，全渠道 | Opseron",
      description:
        "POS、线上订单、库存与开票在同一个平台。渠道对账、需求预测、服务客户——不用重复录入。",
      ogTitle: "每个渠道，一套库存。",
      ogDesc: "零售与电商，一套系统。",
      hero: {
        kicker: "解决方案 — 零售与电商",
        titleA: "每个渠道，",
        titleEm: "一套",
        titleB: "库存。",
        sub: "门店、线上、批发——一套库存、一套账簿、一份客户档案。随处销售，什么都不用重录。",
        ctas: [
          { label: "预约演示", href: "/contact" },
          { label: "查看功能", href: "/features#crm-sales" },
        ],
      },
      challenges: {
        label: "痛点",
        title: "零售通常在哪些环节出问题",
        lede: "渠道的增长速度永远快过用来管理它们的工具。",
        items: [
          {
            title: "渠道之间不共享库存",
            desc: "线上已卖、门店也已卖，是每天都会发生的事。",
          },
          {
            title: "对账靠手工",
            desc: "四个渠道的收款靠人工核对。",
          },
          {
            title: "客户是碎片化的",
            desc: "同一个买家存在于三个系统、三份历史里。",
          },
          {
            title: "需求靠猜",
            desc: "补货总是等货架空了才发生。",
          },
        ],
      },
      how: {
        label: "Opseron 如何帮助你",
        title: "一套库存，全渠道",
        lede: "每一笔销售扣减同一份库存、计入同一套账簿、更新同一份客户档案——无论发生在哪里。",
        items: [
          {
            module: "商务",
            points: [
              "所有渠道的订单汇入一条队列",
              "订单到发票自动化",
              "针对原订单处理退货",
              "按渠道与客户的价目表",
            ],
          },
          {
            module: "库存",
            points: [
              "门店与仓库实时库存",
              "库间调拨单",
              "按 SKU 的需求预测",
              "提前发现差异的循环盘点",
            ],
          },
          {
            module: "CRM 与营销",
            points: [
              "每个买家一条客户档案",
              "行为评分与细分",
              "带归因的营销活动",
              "利于复购的客户历史",
            ],
          },
          {
            module: "财务",
            points: [
              "按渠道的收入报告",
              "按渠道的收款对账",
              "供应商发票与采购单匹配",
              "跨境销售的多币种支持",
            ],
          },
        ],
      },
      outcomes: {
        label: "什么将改变",
        title: "上线后的第一个月",
        items: [
          "超卖停止——库存按设计共享",
          "对账时间降低一个数量级",
          "购物者的历史是一份档案，而不是三份",
          "补货决策跟着预测走",
          "月底结账把所有渠道纳入其中",
        ],
      },
      stats: [
        { value: "1×", label: "库存清点一次，处处可见" },
        { value: "<24h", label: "跑通零售 ERP" },
        { value: "5×", label: "低于传统套件的总拥有成本" },
      ],
      other: {
        label: "相关解决方案",
        title: "也许也适合你",
        items: [
          {
            title: "分销与批发",
            desc: "支撑业务后端的多仓库流转。",
            cta: { label: "了解分销", href: "/solutions/distribution" },
          },
          {
            title: "专业服务",
            desc: "面向服务型零售商的项目与计费。",
            cta: { label: "了解服务", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "随处销售，只清一次",
        titleA: "一套库存，",
        titleEm: "每一个",
        titleB: "渠道。",
        sub: "30 分钟演示，看零售链条现场运转。",
        primary: { label: "预约演示", href: "/contact" },
        secondary: { label: "查看价格", href: "/pricing" },
      },
    },
  },

  security: {
    title: "安全与合规 — CNDP、GDPR 就绪 | Opseron",
    description:
      "加密、基于角色的访问、行级隔离与不可变审计日志。CNDP Loi 09-08 与 GDPR 按设计就绪。数据驻留于你选择的地区。",
    ogTitle: "信任是内置功能，不是附加项。",
    ogDesc: "加密、隔离、不可变审计。出厂即内置。",
    hero: {
      kicker: "安全与合规",
      titleA: "信任是",
      titleEm: "设计",
      titleB: "出来的，不是喊出来的。",
      sub: "基于角色的访问、行级隔离、不可变审计轨迹与加密——内置于平台核心，而不是事后加装。",
      ctas: [
        { label: "预约演示", href: "/contact" },
        { label: "阅读平台文档", href: "/platform" },
      ],
    },
    pillars: {
      label: "支柱",
      title: "把安全当作架构",
      lede: "每一条数据通路都经过同样的控制——不存在某个模块可以绕过的后门。",
      items: [
        {
          title: "访问控制",
          desc: "权限在模块级与记录级都基于角色，并按实体与分支行级隔离。",
          bullets: ["每条路由都有 RBAC", "按分支/实体的行级隔离", "最小权限默认"],
        },
        {
          title: "不可变审计",
          desc: "每一项敏感操作都记录在防篡改、链式锚定的审计日志中。",
          bullets: ["Merkle 链式审计根", "不可删除、不可静默修改", "每条记录的完整事件历史"],
        },
        {
          title: "加密",
          desc: "数据传输与静态均加密，密钥管理由平台处理。",
          bullets: ["传输 TLS", "静态加密", "安全的密钥处理"],
        },
        {
          title: "数据保护",
          desc: "CNDP Loi 09-08 与 GDPR 就绪的处理流程，数据主体权利天生受支持。",
          bullets: ["CNDP Loi 09-08 支持", "GDPR 就绪工作流", "抑制与同意管理"],
        },
        {
          title: "数据驻留",
          desc: "选择数据所在地区。随时以开放格式导出。",
          bullets: ["客户自选地区", "开放格式导出", "Enterprise 提供本地部署"],
        },
        {
          title: "运营安全",
          desc: "备份、监控与安全更新是平台的一部分，不是你的负担。",
          bullets: ["自动备份", "可用性监控", "依赖与安全补丁"],
        },
      ],
    },
    ops: {
      label: "运营",
      title: "保持运转的因素",
      lede: "让平台又快又稳的工程纪律，也正是让它安全的纪律。",
      items: [
        {
          title: "备份与恢复",
          desc: "自动备份，配合经测试的恢复流程与时间点恢复。",
        },
        {
          title: "监控与告警",
          desc: "跨平台的服务健康、延迟与错误追踪，主动告警。",
        },
        {
          title: "无停机更新",
          desc: "持续部署，零停机发布，计划内维护窗口。",
        },
        {
          title: "访问审查",
          desc: "管理操作有日志并定期审查；权限跟随角色，而非习惯。",
        },
      ],
    },
    compliance: {
      label: "合规",
      title: "全球就绪，合规原生",
      lede: "Opseron 的设计目标是：合规项目可以建立在它之上——而合规不应成为你的项目。",
      items: [
        {
          title: "CNDP Loi 09-08",
          desc: "数据主体权利、同意与抑制内置于 CRM 与营销模块。",
        },
        {
          title: "GDPR",
          desc: "处理记录、导出与擦除流程，以及支撑问责制的审计轨迹。",
        },
        {
          title: "本地税务规则",
          desc: "税率、法定扣款与申报规则可按国家配置——含 TVA、VAT、销售税与社保缴款。",
        },
        {
          title: "合同保障",
          desc: "企业协议包含数据处理条款、可用性承诺与安全附录。",
        },
      ],
    },
    cta: {
      kicker: "来审计我们",
      titleA: "在演示里",
      titleEm: "亲眼看",
      titleB: "这些控制。",
      sub: "30 分钟、你的场景——包括安全架构。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "联系销售", href: "/contact" },
    },
  },

  about: {
    title: "关于 Opseron — 平台背后的公司",
    description:
      "Opseron 的信念是：公司应该靠一套系统运转，而不是一堆工具的拼凑。了解我们的使命、原则与平台背后的工程。",
    hero: {
      kicker: "关于 Opseron",
      titleA: "公司应该靠",
      titleEm: "一套",
      titleB: "系统运转。",
      sub: "我们打造企业操作系统：CRM、ERP、MRP、HRM 与 BI 建立在单一数据模型上，价格中型公司真正付得起。",
    },
    story: {
      label: "故事",
      title: "从零构筑，而不是拼凑而成",
      paragraphs: [
        "Opseron 始于一个简单观察：多数公司的问题不是软件，而是「蔓延」。八个工具、十二个账号、五个电子表格——而连接它们的人，通常是一位本就全职在身的员工。",
        "所以我们做了相反的事：一个数据模型，外加一个事件总线，每个模块共享同一批客户、产品、团队与事件。报价变成订单、订单变成发票、发票变成分录——每一次都自动完成，中间无需人员。",
        "我们是一家工程驱动的公司，总部不属于任何特定地点，却又无处不在。团队遍布全球，平台运行在你选择的基础设施上，产品的每句话都是已发布的现实，而不是承诺。",
      ],
    },
    numbers: [
      { value: "24+", label: "个模块共用一个数据模型" },
      { value: "30+", label: "个 API 背后的服务" },
      { value: "6", label: "种界面语言，完整 RTL" },
      { value: "<24h", label: "标准部署时间" },
    ],
    values: {
      label: "价值观",
      title: "我们的优化目标",
      items: [
        {
          title: "零重复录入",
          desc: "每个功能都用一个问题来评判：它是在消除敲键盘，还是在增加？",
        },
        {
          title: "单一真相来源",
          desc: "数据只写入一次、处处可信。没有主数据之争，没有对账之惑。",
        },
        {
          title: "始终实时",
          desc: "批处理思维属于批处理公司。平台随事件即时反应。",
        },
        {
          title: "客户速度",
          desc: "软件的意义在于：下周一比周五更好。我们朝这个方向迭代。",
        },
      ],
    },
    principles: {
      label: "原则",
      title: "我们如何构建",
      items: [
        "小步快跑，频繁交付——部署持续且无破坏。",
        "默认开放——API、webhook 与导出都是一等公民。",
        "安全是架构，而不是清单。",
        "人类在环路中——自动化负责提议，人负责决策。",
        "平台应当不费心运行：备份、监控与更新都由平台包办。",
      ],
    },
    cta: {
      kicker: "来亲眼看看",
      titleA: "见一见",
      titleEm: "系统，",
      titleB: "而不是幻灯片。",
      sub: "可运行平台、你的场景、三十分钟。",
      primary: { label: "预约演示", href: "/contact" },
      secondary: { label: "阅读博客", href: "/blog" },
    },
  },

  contact: {
    title: "联系 Opseron — 预约演示或联系销售",
    description:
      "预约 30 分钟演示、用你自己的场景，或与我们聊聊定价、迁移与部署。24 小时内回复。",
    hero: {
      kicker: "联系",
      titleA: "和真正",
      titleEm: "做事的人",
      titleB: "聊聊。",
      sub: "预约演示、咨询迁移，或者问一个尖锐的问题。24 小时内真人回复。",
    },
    form: {
      name: "姓名",
      email: "工作邮箱",
      company: "公司",
      size: "公司规模",
      sizes: ["1–19 人", "20–99 人", "100–499 人", "500–999 人", "1,000+ 人"],
      country: "国家 / 地区",
      message: "你想用什么跑在一套系统上？",
      messagePlaceholder: "例如：一家 120 人的公司的销售、制造与财务……",
      submit: "发送消息",
      submitMailto: "发送",
      error: "请填写姓名、邮箱与消息。",
      success: "谢谢——消息已就绪，在你的邮件应用里。我们会在 24 小时内回复。",
      required: "必填",
    },
    info: {
      label: "直连",
      title: "或直接联系我们",
      lede: "其余一切，都有真人在。",
      items: [
        { title: "销售", desc: "sales@opseron.com", href: "mailto:sales@opseron.com" },
        { title: "一般咨询", desc: "hello@opseron.com", href: "mailto:hello@opseron.com" },
        { title: "平台", desc: "探索平台", href: "/platform" },
        { title: "文档", desc: "开发者与管理员文档", href: "https://github.com/init-abdellm/opseron" },
      ],
    },
    response: {
      label: "回复时间",
      title: "接下来会发生什么",
      items: [
        { title: "24 小时", desc: "真人回复你的消息——不是机器人，也不是邮件序列。" },
        { title: "当周演示", desc: "我们安排 30 分钟演示，由熟悉产品的工程师主持。" },
        { title: "24 小时部署", desc: "你决定推进，沙盒即刻变成生产系统。" },
      ],
    },
  },

  blogIndex: {
    title: "博客 — 靠一套系统经营公司 | Opseron",
    description:
      "关于 ERP、CRM、MRP、HR、数据保护与摆脱工具蔓延的务实文章。来自 Opseron 团队。",
    hero: {
      kicker: "期刊",
      titleA: "关于把公司",
      titleEm: "经营好",
      titleB: "的笔记。",
      sub: "关于运营、软件与工具蔓延之账的务实文章。没有新闻稿。",
    },
    readTime: "分钟阅读",
    noPosts: "此语言暂无文章。英文版有更多内容。",
    backToBlog: "返回期刊",
    categories: ["运营", "ERP", "MRP", "合规"],
  },

  notFound: {
    kicker: "错误 404 — 坐标丢失",
    titleA: "这个页面",
    titleEm: "不存在",
    titleB: "。",
    sub: "系统在此地址什么都没找到。其他一切正常运转。",
    home: { label: "返回首页", href: "/" },
    explore: { label: "探索平台", href: "/platform" },
  },

  legal: {
    privacy: {
      title: "隐私政策 | Opseron",
      description: "Opseron Technologies 如何收集、使用和保护个人数据——符合 CNDP 09-08 号法律与 GDPR。",
      heading: "隐私政策",
      updated: "最后更新：2026 年 8 月 4 日",
      intro: "本政策说明 Opseron Technologies（Opseron，我们）在您访问我们的网站或使用 Opseron 平台时如何收集、使用和保护个人数据。",
      sections: [
        {
          heading: "我们是谁",
          body: "Opseron Technologies 是运营本网站和 Opseron 平台的公司。如有隐私问题，请联系 hello@opseron.com —— 由真人回复。",
        },
        {
          heading: "我们收集什么",
          body: "我们收集您提供给我们的信息，以及您使用服务过程中产生的信息。",
          list: [
            "账户数据：姓名、工作邮箱、公司和凭证。",
            "使用数据：访问页面、使用功能、会话活动和性能信号。",
            "交易数据：订单、发票和支持请求记录。",
            "通信：您通过表单或电子邮件发送给我们的消息。",
            "终端用户数据：如果您是我们某位客户的客户，我们将根据数据处理协议代表该客户处理这些数据。",
          ],
        },
        {
          heading: "我们如何使用",
          body: "我们使用个人数据来提供服务、保障安全、提供支持、改进产品，并在征得您同意后发送产品资讯。",
          list: [
            "运营、维护和保护平台。",
            "提供支持并回应请求。",
            "发送服务通知，以及在征得同意后发送营销信息。",
            "分析使用情况以改进性能和功能。",
            "履行法律义务。",
          ],
        },
        {
          heading: "法律依据",
          body: "我们基于以下法律依据处理个人数据：合同履行、合法利益、同意和法律义务。您可以随时撤回同意。",
        },
        {
          heading: "共享与处理者",
          body: "我们绝不出售个人数据。我们与协助运营服务的处理者（托管、邮件投递、支持工具）共享数据，并以合同约束其遵守您的指示。完整的次级处理者清单可应要求提供。",
        },
        {
          heading: "保存与安全",
          body: "数据仅在上文所述目的所需期间或法律要求的期限内保存。传输中和静态数据均加密；访问基于角色并留痕审计。如发生影响您数据的泄露事件，我们将依法通知您及相关机构。",
          list: [
            "传输中（TLS）与静态数据加密。",
            "基于角色的访问控制与审计日志。",
            "自动备份，恢复流程经过测试。",
            "应要求删除，绝不悄悄保留。",
          ],
        },
        {
          heading: "您的权利",
          body: "根据您所在地区，您可能有权访问、更正、删除或导出您的个人数据，反对或限制处理，以及要求数据可移植性。我们依据 CNDP 09-08 号法律（摩洛哥）和 GDPR（欧洲）保障这些权利，包括通过客户保障其终端用户的权利。",
          list: [
            "访问权",
            "更正权",
            "删除权",
            "数据可移植权",
            "反对与限制处理权",
          ],
        },
        {
          heading: "Cookie 与类似技术",
          body: "我们使用必要 Cookie 来运行服务，并使用可选分析 Cookie 了解整体使用情况。您可以在浏览器中控制 Cookie；平台在无可选 Cookie 的情况下也能正常运行。",
        },
        {
          heading: "国际传输",
          body: "我们提供您所选地区的数据驻留。当数据跨境流动时，我们依据标准合同条款和同等保障措施执行。",
        },
        {
          heading: "本政策的变更",
          body: "随着服务的发展，我们可能更新本政策。重大变更将在此页面公布，必要时以电子邮件通知。上方的生效日期始终显示最新版本。",
        },
      ],
      contact: "对本政策或您的数据有疑问？请写信给我们 —— 我们会在 72 小时内回复。",
    },
    terms: {
      title: "服务条款 | Opseron",
      description: "管理客户和访客使用 opseron.com 与 Opseron 平台的条款。",
      heading: "服务条款",
      updated: "最后更新：2026 年 8 月 4 日",
      intro: "本条款管理您对 Opseron 平台和本网站的使用。创建账户或使用服务即表示您接受本条款。对于客户，订单表格与本条款共同构成协议。",
      sections: [
        {
          heading: "服务",
          body: "Opseron 提供通过互联网访问的一体化企业管理平台（ERP、CRM、MRP、HRM 等）。我们持续改进：功能可能在合理通知后新增、变更或移除。",
        },
        {
          heading: "账户与访问",
          body: "您对工作区中的账户负责，包括用户的行为和凭证的保密性。对于违反本条款使用的账户，我们可能予以暂停。",
          list: [
            "一人一账户，采用基于角色的权限。",
            "妥善保管凭证；及时报告滥用行为。",
            "提供准确的公司与账单信息。",
          ],
        },
        {
          heading: "费用与付款",
          body: "套餐按每位用户每月计费（或按协议）。发票按约定条款到期。逾期付款可能在通知后导致服务暂停。下一续费期的价格变更将提前至少 30 天公布。",
        },
        {
          heading: "可接受使用",
          body: "您不得使用本服务违反法律、发送未经请求的商业消息、存储非法内容，或试图未经授权访问平台、我们的系统或其他客户的数据。",
          list: [
            "不得含有非法或侵权内容。",
            "不得发送垃圾邮件或滥用消息功能。",
            "不得进行探测、抓取或未经授权的自动化操作。",
            "不得超出法律允许范围进行逆向工程。",
          ],
        },
        {
          heading: "客户数据",
          body: "您输入平台的数据归您所有。我们处理这些数据以提供服务，不会出售，并在终止时删除。作为客户终端用户数据的处理者，我们根据数据处理协议遵循客户的指示。",
        },
        {
          heading: "可用性与支持",
          body: "我们的平台月度可用性目标为 99.9%，计划内维护除外。标准套餐包含支持服务并承诺响应时间；企业协议另附专属 SLA 和支持联系人。",
        },
        {
          heading: "知识产权",
          body: "平台、其设计和文档归 Opseron Technologies 所有。您保留对自身数据的全部权利。在订阅期间，我们授予您非独占、不可转让的服务使用权，用于您的业务。",
        },
        {
          heading: "保密义务",
          body: "双方对对方的非公开信息保密。这包括您的数据、我们的价格与架构，以及任何明确标记或合理视为机密的信息。",
        },
        {
          heading: "责任限制",
          body: "服务以合理注意提供。在法律允许的范围内，我们的总责任以您于索赔前十二个月内支付的费用为限。我们不对间接或后果性损害负责，包括利润损失或数据丢失。",
        },
        {
          heading: "期限与终止",
          body: "您的订阅按约定期限续期。您可以在续期时取消；工作区在已付费期间内保持可用，账户关闭前可导出数据。若您违反本条款且未在 30 天内纠正，我们可在通知后终止服务。",
        },
        {
          heading: "变更与适用法律",
          body: "我们可在合理通知后更新本条款；通知后继续使用视为接受。本条款受摩洛哥王国法律管辖，双方接受其法院管辖。",
        },
      ],
      contact: "对本条款有疑问？请写信给我们 —— 我们回复每一封来信。",
    },
  },
};

export default content;