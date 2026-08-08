import type { Locale, ModuleDef, SiteContent, SeoMeta } from "./types";

export interface UiStrings {
  nav: {
    platform: string;
    features: string;
    pricing: string;
    solutions: string;
    security: string;
    blog: string;
    contact: string;
    signIn: string;
    demo: string;
  };
  solutionsMenu: { label: string; href: string }[];
  footer: {
    tagline: string;
    product: string;
    company: string;
    resources: string;
    legal: string;
    rights: string;
    made: string;
    rss: string;
    privacy: string;
    terms: string;
  };
  pages: {
    productLabel: string;
    companyLabel: string;
    resourcesLabel: string;
    legalLabel: string;
  };
  common: {
    readMore: string;
    learnMore: string;
    getStarted: string;
    back: string;
    skipToContent: string;
    openMenu: string;
    closeMenu: string;
    chooseLanguage: string;
    home: string;
    onThisPage: string;
  };
  modules: ModuleDef[];
}

function modulesFor(n: { crm: string[]; cpq: string[]; marketing: string[]; finance: string[]; hr: string[]; procurement: string[]; mrp: string[]; projects: string[]; support: string[]; knowledge: string[]; automation: string[]; ai: string[]; compliance: string[]; analytics: string[] }): ModuleDef[] {
  return [
    { id: "crm", name: n.crm[0], tag: n.crm[1], desc: n.crm[2] },
    { id: "cpq", name: n.cpq[0], tag: n.cpq[1], desc: n.cpq[2] },
    { id: "marketing", name: n.marketing[0], tag: n.marketing[1], desc: n.marketing[2] },
    { id: "finance", name: n.finance[0], tag: n.finance[1], desc: n.finance[2] },
    { id: "hr", name: n.hr[0], tag: n.hr[1], desc: n.hr[2] },
    { id: "procurement", name: n.procurement[0], tag: n.procurement[1], desc: n.procurement[2] },
    { id: "mrp", name: n.mrp[0], tag: n.mrp[1], desc: n.mrp[2] },
    { id: "projects", name: n.projects[0], tag: n.projects[1], desc: n.projects[2] },
    { id: "support", name: n.support[0], tag: n.support[1], desc: n.support[2] },
    { id: "knowledge", name: n.knowledge[0], tag: n.knowledge[1], desc: n.knowledge[2] },
    { id: "automation", name: n.automation[0], tag: n.automation[1], desc: n.automation[2] },
    { id: "ai", name: n.ai[0], tag: n.ai[1], desc: n.ai[2] },
    { id: "compliance", name: n.compliance[0], tag: n.compliance[1], desc: n.compliance[2] },
    { id: "analytics", name: n.analytics[0], tag: n.analytics[1], desc: n.analytics[2] },
  ];
}

const EN: UiStrings = {
  nav: {
    platform: "Platform",
    features: "Features",
    pricing: "Pricing",
    solutions: "Solutions",
    security: "Security",
    blog: "Blog",
    contact: "Contact",
    signIn: "Sign in",
    demo: "Book a demo",
  },
  solutionsMenu: [
    { label: "Manufacturing", href: "/solutions/manufacturing" },
    { label: "Distribution & wholesale", href: "/solutions/distribution" },
    { label: "Professional services", href: "/solutions/services" },
    { label: "Retail & e-commerce", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "One platform. Every operation. Zero re-entry.",
    product: "Product",
    company: "Company",
    resources: "Resources",
    legal: "Legal",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "Designed for operators, everywhere.",
    rss: "RSS feed",
    privacy: "Privacy",
    terms: "Terms",
  },
  pages: {
    productLabel: "Product",
    companyLabel: "Company",
    resourcesLabel: "Resources",
    legalLabel: "Legal",
  },
  common: {
    readMore: "Read the article",
    learnMore: "Learn more",
    getStarted: "Get started",
    back: "Back to blog",
    skipToContent: "Skip to content",
    openMenu: "Open menu",
    closeMenu: "Close menu",
    chooseLanguage: "Language",
    home: "Home",
    onThisPage: "On this page",
  },
  modules: modulesFor({
    crm: ["CRM & Sales", "Leads · pipeline · forecasts", "Capture every lead, qualify it with behavioral scoring, and manage the full pipeline from first contact to signed contract."],
    cpq: ["Quotations & CPQ", "Quotes · approvals · e-signature", "Generate professional quotes with price, discount, and margin rules, route them through approvals, and sign electronically."],
    marketing: ["Marketing", "Campaigns · email · scoring", "Design, send and measure email campaigns with A/B testing, suppression rules and real-time attribution."],
    finance: ["Finance & Accounting", "GL · invoices · assets · budgets", "Chart of accounts, customer and vendor invoicing, bank reconciliation, fixed assets, budgets and multicurrency."],
    hr: ["HR & Payroll", "Employees · leave · payslips", "Full employee records, leave and time tracking, payroll with statutory contributions, and payslips."],
    procurement: ["Procurement & Inventory", "RFQs · purchase orders · warehouses", "Requisitions with approvals, tenders, purchase orders, multi-warehouse stock, lots and serial numbers."],
    mrp: ["Manufacturing (MRP)", "BOMs · work orders · capacity", "Bill of materials, work orders, capacity planning, and quality control from routing to finished goods."],
    projects: ["Projects & Services", "Tasks · time · budgets", "Projects with milestones and dependencies, time tracking, budgets and profitability per engagement."],
    support: ["Support & Service Desk", "Tickets · SLA · portal", "Tickets with priorities and SLAs, automatic escalation, and a customer portal for submissions and tracking."],
    knowledge: ["Knowledge Base", "Internal & customer articles", "A searchable knowledge base with suggested articles and versioned content for customers and teams."],
    automation: ["Workflow Automation", "No-code rules · triggers", "Build automations without code: late invoice, low stock, SLA breach — the system handles the follow-up."],
    ai: ["AI Copilot", "Insights · writing · recommendations", "An assistant that watches your data, predicts churn and shortages, drafts emails, and explains anomalies."],
    compliance: ["Compliance", "CNDP · GDPR · audit trail", "Data protection by design, immutable audit logs and role-based access across the whole platform."],
    analytics: ["Analytics & BI", "Dashboards · exports · reports", "Real-time dashboards per department, cross-module profitability, and exports to PDF and Excel."],
  }),
};

const FR: UiStrings = {
  nav: {
    platform: "Plateforme",
    features: "Fonctionnalités",
    pricing: "Tarifs",
    solutions: "Solutions",
    security: "Sécurité",
    blog: "Blog",
    contact: "Contact",
    signIn: "Connexion",
    demo: "Réserver une démo",
  },
  solutionsMenu: [
    { label: "Industrie", href: "/solutions/manufacturing" },
    { label: "Distribution & négoce", href: "/solutions/distribution" },
    { label: "Services professionnels", href: "/solutions/services" },
    { label: "Retail & e-commerce", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "Une plateforme. Toutes les opérations. Zéro ressaisie.",
    product: "Produit",
    company: "Entreprise",
    resources: "Ressources",
    legal: "Légal",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "Conçu pour les opérateurs, partout.",
    rss: "Flux RSS",
    privacy: "Confidentialité",
    terms: "Conditions",
  },
  pages: {
    productLabel: "Produit",
    companyLabel: "Entreprise",
    resourcesLabel: "Ressources",
    legalLabel: "Légal",
  },
  common: {
    readMore: "Lire l'article",
    learnMore: "En savoir plus",
    getStarted: "Commencer",
    back: "Retour au blog",
    skipToContent: "Aller au contenu",
    openMenu: "Ouvrir le menu",
    closeMenu: "Fermer le menu",
    chooseLanguage: "Langue",
    home: "Accueil",
    onThisPage: "Sur cette page",
  },
  modules: modulesFor({
    crm: ["CRM & Ventes", "Prospects · pipeline · prévisions", "Capturez chaque prospect, qualifiez-le par scoring comportemental et pilotez le pipeline de la première prise de contact au contrat signé."],
    cpq: ["Devis & CPQ", "Devis · approbations · e-signature", "Générez des devis professionnels avec règles de prix, remises et marges, circuit d'approbation et signature électronique."],
    marketing: ["Marketing", "Campagnes · email · scoring", "Créez, envoyez et mesurez des campagnes email avec tests A/B, listes de suppression et attribution en temps réel."],
    finance: ["Finance & Comptabilité", "Plan comptable · factures · immobilisations", "Plan comptable, factures clients et fournisseurs, rapprochement bancaire, immobilisations, budgets et multi-devises."],
    hr: ["RH & Paie", "Employés · congés · bulletins", "Dossier complet des employés, congés et temps de travail, paie avec cotisations légales et bulletins de paie."],
    procurement: ["Achats & Stocks", "BA · bons de commande · entrepôts", "Demandes avec approbation, appels d'offres, bons de commande, stocks multi-entrepôts, lots et numéros de série."],
    mrp: ["Fabrication (MRP)", "Nomenclatures · ordres · capacité", "Nomenclatures de fabrication, ordres de travail, planification de capacité et contrôle qualité de l'entrée au produit fini."],
    projects: ["Projets & Services", "Tâches · temps · budgets", "Projets avec jalons et dépendances, suivi du temps, budgets et rentabilité par mission."],
    support: ["Support & Service Desk", "Tickets · SLA · portail", "Tickets avec priorités et SLA, escalade automatique et portail client pour soumettre et suivre les demandes."],
    knowledge: ["Base de connaissances", "Articles internes & clients", "Base de connaissances interrogeable avec suggestions d'articles et contenu versionné pour clients et équipes."],
    automation: ["Automatisation", "Règles no-code · déclencheurs", "Construisez des automatisations sans code : facture impayée, stock bas, SLA dépassé — le système gère le suivi."],
    ai: ["Assistant IA", "Analyses · rédaction · recommandations", "Un assistant qui surveille vos données, anticipe churn et ruptures, rédige des emails et explique les anomalies."],
    compliance: ["Conformité", "CNDP · RGPD · journal d'audit", "Protection des données par conception, journal d'audit immuable et accès par rôles sur toute la plateforme."],
    analytics: ["Analytics & BI", "Tableaux de bord · exports · rapports", "Tableaux de bord temps réel par département, rentabilité inter-modules et exports PDF et Excel."],
  }),
};

const DE: UiStrings = {
  nav: {
    platform: "Plattform",
    features: "Funktionen",
    pricing: "Preise",
    solutions: "Lösungen",
    security: "Sicherheit",
    blog: "Blog",
    contact: "Kontakt",
    signIn: "Anmelden",
    demo: "Demo buchen",
  },
  solutionsMenu: [
    { label: "Fertigung", href: "/solutions/manufacturing" },
    { label: "Vertrieb & Großhandel", href: "/solutions/distribution" },
    { label: "Dienstleistungen", href: "/solutions/services" },
    { label: "Einzelhandel & E-Commerce", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "Eine Plattform. Alle Abläufe. Keine Doppelerfassung.",
    product: "Produkt",
    company: "Unternehmen",
    resources: "Ressourcen",
    legal: "Rechtliches",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "Für Betriebsverantwortliche überall entwickelt.",
    rss: "RSS-Feed",
    privacy: "Datenschutz",
    terms: "AGB",
  },
  pages: {
    productLabel: "Produkt",
    companyLabel: "Unternehmen",
    resourcesLabel: "Ressourcen",
    legalLabel: "Rechtliches",
  },
  common: {
    readMore: "Artikel lesen",
    learnMore: "Mehr erfahren",
    getStarted: "Loslegen",
    back: "Zurück zum Blog",
    skipToContent: "Zum Inhalt springen",
    openMenu: "Menü öffnen",
    closeMenu: "Menü schließen",
    chooseLanguage: "Sprache",
    home: "Start",
    onThisPage: "Auf dieser Seite",
  },
  modules: modulesFor({
    crm: ["CRM & Vertrieb", "Leads · Pipeline · Prognosen", "Erfassen Sie jeden Lead, qualifizieren Sie ihn mit Verhaltens-Scoring und steuern Sie die Pipeline vom Erstkontakt bis zum Vertrag."],
    cpq: ["Angebote & CPQ", "Angebote · Freigaben · E-Signatur", "Professionelle Angebote mit Preis-, Rabatt- und Margenregeln, Freigabeworkflow und elektronischer Signatur."],
    marketing: ["Marketing", "Kampagnen · E-Mail · Scoring", "E-Mail-Kampagnen erstellen, versenden und messen — mit A/B-Tests, Sperrlisten und Echtzeit-Attribution."],
    finance: ["Finanzen & Buchhaltung", "Kontenplan · Rechnungen · Anlagen", "Kontenplan, Kunden- und Lieferantenrechnungen, Bankabgleich, Anlagevermögen, Budgets und Mehrwährung."],
    hr: ["HR & Lohn", "Mitarbeiter · Urlaub · Gehaltsabrechnungen", "Vollständige Mitarbeiterakten, Urlaubs- und Arbeitszeiterfassung, Lohnabrechnung mit gesetzlichen Beiträgen."],
    procurement: ["Beschaffung & Lager", "BA · Bestellungen · Lager", "Anforderungen mit Freigabe, Ausschreibungen, Bestellungen, Lagerverwaltung mit Losen und Seriennummern."],
    mrp: ["Fertigung (MRP)", "Stücklisten · Aufträge · Kapazität", "Stücklisten, Arbeitsaufträge, Kapazitätsplanung und Qualitätskontrolle von der Einlastung bis zum Endprodukt."],
    projects: ["Projekte & Services", "Aufgaben · Zeit · Budgets", "Projekte mit Meilensteinen und Abhängigkeiten, Zeiterfassung, Budgets und Rentabilität je Engagement."],
    support: ["Support & Service Desk", "Tickets · SLA · Portal", "Tickets mit Prioritäten und SLAs, automatische Eskalation und ein Kundenportal für Anfragen und Tracking."],
    knowledge: ["Wissensdatenbank", "Interne & Kunden-Artikel", "Eine durchsuchbare Wissensdatenbank mit Artikelvorschlägen und versioniertem Inhalt für Kunden und Teams."],
    automation: ["Workflow-Automatisierung", "No-Code-Regeln · Trigger", "Automatisierungen ohne Code: überfällige Rechnung, niedriger Bestand, SLA-Überschreitung — das System übernimmt."],
    ai: ["KI-Co-Pilot", "Einblicke · Texte · Empfehlungen", "Ein Assistent, der Ihre Daten überwacht, Abwanderung und Engpässe vorhersagt, E-Mails entwirft und Anomalien erklärt."],
    compliance: ["Compliance", "DSGVO · Prüfprotokoll", "Datenschutz durch Design, manipulierungsfreie Prüfprotokolle und rollenbasierter Zugriff auf der gesamten Plattform."],
    analytics: ["Analytics & BI", "Dashboards · Exporte · Berichte", "Echtzeit-Dashboards je Abteilung, modulübergreifende Rentabilität und Exporte nach PDF und Excel."],
  }),
};

const ES: UiStrings = {
  nav: {
    platform: "Plataforma",
    features: "Funciones",
    pricing: "Precios",
    solutions: "Soluciones",
    security: "Seguridad",
    blog: "Blog",
    contact: "Contacto",
    signIn: "Iniciar sesión",
    demo: "Reservar demo",
  },
  solutionsMenu: [
    { label: "Fabricación", href: "/solutions/manufacturing" },
    { label: "Distribución y mayoristas", href: "/solutions/distribution" },
    { label: "Servicios profesionales", href: "/solutions/services" },
    { label: "Retail y e-commerce", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "Una plataforma. Todas las operaciones. Cero reintroducción.",
    product: "Producto",
    company: "Empresa",
    resources: "Recursos",
    legal: "Legal",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "Diseñado para operadores, en todo el mundo.",
    rss: "Canal RSS",
    privacy: "Privacidad",
    terms: "Términos",
  },
  pages: {
    productLabel: "Producto",
    companyLabel: "Empresa",
    resourcesLabel: "Recursos",
    legalLabel: "Legal",
  },
  common: {
    readMore: "Leer el artículo",
    learnMore: "Más información",
    getStarted: "Empezar",
    back: "Volver al blog",
    skipToContent: "Saltar al contenido",
    openMenu: "Abrir menú",
    closeMenu: "Cerrar menú",
    chooseLanguage: "Idioma",
    home: "Inicio",
    onThisPage: "En esta página",
  },
  modules: modulesFor({
    crm: ["CRM y Ventas", "Oportunidades · pipeline · pronósticos", "Captura cada oportunidad, calcifícala mediante scoring de comportamiento y gestiona el pipeline del primer contacto al contrato firmado."],
    cpq: ["Cotizaciones y CPQ", "Presupuestos · aprobaciones · e-firma", "Genera presupuestos profesionales con reglas de precio, descuentos y márgenes, flujo de aprobación y firma electrónica."],
    marketing: ["Marketing", "Campañas · email · scoring", "Diseña, envía y mide campañas de email con pruebas A/B, listas de supresión y atribución en tiempo real."],
    finance: ["Finanzas y Contabilidad", "Plan contable · facturas · activos", "Plan contable, facturación de clientes y proveedores, conciliación bancaria, activos fijos, presupuestos y multimoneda."],
    hr: ["RR. HH. y Nómina", "Empleados · vacaciones · nóminas", "Expediente completo del empleado, vacaciones y jornada, nómina con cotizaciones legales y recibos de salario."],
    procurement: ["Compras e Inventario", "Solicitudes · pedidos · almacenes", "Solicitudes con aprobación, licitaciones, pedidos de compra, stock multi-almacén con lotes y números de serie."],
    mrp: ["Fabricación (MRP)", "Listas de materiales · órdenes · capacidad", "Listas de materiales, órdenes de fabricación, planificación de capacidad y control de calidad hasta el producto terminado."],
    projects: ["Proyectos y Servicios", "Tareas · tiempo · presupuestos", "Proyectos con hitos y dependencias, seguimiento de tiempo, presupuestos y rentabilidad por servicio."],
    support: ["Soporte y Service Desk", "Tickets · SLA · portal", "Tickets con prioridades y SLA, escalado automático y un portal de cliente para enviar y seguir solicitudes."],
    knowledge: ["Base de conocimiento", "Artículos internos y de cliente", "Una base de conocimiento buscable con artículos sugeridos y contenido versionado para clientes y equipos."],
    automation: ["Automatización", "Reglas no-code · disparadores", "Crea automatizaciones sin código: factura vencida, stock bajo, SLA incumplido — el sistema hace el seguimiento."],
    ai: ["Copiloto IA", "Análisis · redacción · recomendaciones", "Un asistente que vigila tus datos, predice abandono y roturas de stock, redacta emails y explica anomalías."],
    compliance: ["Cumplimiento", "RGPD · registro de auditoría", "Protección de datos por diseño, registros de auditoría inmutables y acceso basado en roles en toda la plataforma."],
    analytics: ["Analítica y BI", "Dashboards · exportaciones · informes", "Paneles en tiempo real por departamento, rentabilidad entre módulos y exportación a PDF y Excel."],
  }),
};

const ZH: UiStrings = {
  nav: {
    platform: "平台",
    features: "功能",
    pricing: "定价",
    solutions: "行业方案",
    security: "安全",
    blog: "博客",
    contact: "联系",
    signIn: "登录",
    demo: "预约演示",
  },
  solutionsMenu: [
    { label: "制造业", href: "/solutions/manufacturing" },
    { label: "分销与批发", href: "/solutions/distribution" },
    { label: "专业服务", href: "/solutions/services" },
    { label: "零售与电商", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "一个平台，覆盖所有运营，零重复录入。",
    product: "产品",
    company: "公司",
    resources: "资源",
    legal: "法律",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "为全球运营者而设计。",
    rss: "RSS 订阅",
    privacy: "隐私政策",
    terms: "服务条款",
  },
  pages: {
    productLabel: "产品",
    companyLabel: "公司",
    resourcesLabel: "资源",
    legalLabel: "法律",
  },
  common: {
    readMore: "阅读文章",
    learnMore: "了解更多",
    getStarted: "开始使用",
    back: "返回博客",
    skipToContent: "跳到内容",
    openMenu: "打开菜单",
    closeMenu: "关闭菜单",
    chooseLanguage: "语言",
    home: "首页",
    onThisPage: "本页内容",
  },
  modules: modulesFor({
    crm: ["CRM 与销售", "线索 · 销售管道 · 预测", "捕捉每条线索，通过行为评分进行资格认定，从首次接触管理到合同签署的全流程。"],
    cpq: ["报价与 CPQ", "报价单 · 审批 · 电子签章", "以定价、折扣和利润率规则生成专业报价，支持审批流程与电子签署。"],
    marketing: ["营销", "活动 · 邮件 · 评分", "设计、发送并衡量邮件营销活动，支持 A/B 测试、退订管理和实时归因。"],
    finance: ["财务与会计", "科目表 · 发票 · 资产", "会计科目表、客户与供应商发票、银行对账、固定资产、预算与多币种支持。"],
    hr: ["人力资源与薪酬", "员工 · 休假 · 工资单", "完整的员工档案、休假与工时管理、含法定缴款的薪酬计算与工资单。"],
    procurement: ["采购与库存", "申请 · 采购单 · 仓库", "带审批的采购申请、询价比价、采购订单、多仓库库存及批次/序列号追踪。"],
    mrp: ["制造 (MRP)", "物料清单 · 工单 · 产能", "物料清单、生产工单、产能规划以及从投料到成品的质量控制。"],
    projects: ["项目与服务", "任务 · 工时 · 预算", "带里程碑与依赖关系的项目、工时追踪、预算和每个项目的盈利能力分析。"],
    support: ["支持与服务台", "工单 · SLA · 门户", "带优先级和 SLA 的工单、自动升级以及客户提交与追踪的门户。"],
    knowledge: ["知识库", "内部与客户文章", "可搜索的知识库，提供文章推荐和带版本的内容，供客户与团队使用。"],
    automation: ["流程自动化", "无代码规则 · 触发条件", "无需编码构建自动化：逾期发票、库存不足、SLA 超时——系统自动跟进处理。"],
    ai: ["AI 助手", "洞察 · 撰写 · 建议", "持续监控数据的助手：预测客户流失与缺货、起草邮件、解释数据异常。"],
    compliance: ["合规", "GDPR · 审计日志", "默认数据保护、不可篡改的审计日志和全平台基于角色的访问控制。"],
    analytics: ["数据分析与 BI", "仪表盘 · 导出 · 报表", "各部门实时仪表盘、跨模块盈利分析和 PDF/Excel 导出。"],
  }),
};

const AR: UiStrings = {
  nav: {
    platform: "المنصة",
    features: "الوظائف",
    pricing: "الأسعار",
    solutions: "الحلول",
    security: "الأمان",
    blog: "المدونة",
    contact: "اتصل بنا",
    signIn: "تسجيل الدخول",
    demo: "احجز عرضاً",
  },
  solutionsMenu: [
    { label: "التصنيع", href: "/solutions/manufacturing" },
    { label: "التوزيع والجملة", href: "/solutions/distribution" },
    { label: "الخدمات المهنية", href: "/solutions/services" },
    { label: "التجزئة والتجارة الإلكترونية", href: "/solutions/retail" },
  ],
  footer: {
    tagline: "منصة واحدة. كل العمليات. صفر إعادة إدخال.",
    product: "المنتج",
    company: "الشركة",
    resources: "الموارد",
    legal: "قانوني",
    rights: "Released under the AGPL-3.0 open-source license.",
    made: "مصمم لأهل التشغيل، في كل مكان.",
    rss: "خلاصة RSS",
    privacy: "سياسة الخصوصية",
    terms: "شروط الخدمة",
  },
  pages: {
    productLabel: "المنتج",
    companyLabel: "الشركة",
    resourcesLabel: "الموارد",
    legalLabel: "قانوني",
  },
  common: {
    readMore: "اقرأ المقال",
    learnMore: "اعرف المزيد",
    getStarted: "ابدأ الآن",
    back: "العودة إلى المدونة",
    skipToContent: "تخطَّ إلى المحتوى",
    openMenu: "فتح القائمة",
    closeMenu: "إغلاق القائمة",
    chooseLanguage: "اللغة",
    home: "الرئيسية",
    onThisPage: "في هذه الصفحة",
  },
  modules: modulesFor({
    crm: ["إدارة العملاء والمبيعات", "العملاء المحتملون · خط الأنابيب · التوقعات", "التقط كل عميل محتمل، وقيّمه بالتسجيل السلوكي، وأدر المسار من أول تواصل حتى توقيع العقد."],
    cpq: ["عروض الأسعار", "عروض · موافقات · توقيع إلكتروني", "أنشئ عروضاً احترافية بقواعد أسعار وخصومات وهوامش، مع سير موافقة وتوقيع إلكتروني."],
    marketing: ["التسويق", "حملات · بريد · تسجيل", "صمّم وأرسل وقِس حملات البريد الإلكتروني مع اختبارات A/B وقوائم إيقاف وإسناد لحظي."],
    finance: ["المالية والمحاسبة", "خطة الحسابات · فواتير · أصول", "خطة الحسابات، فواتير العملاء والموردين، تسوية البنك، الأصول الثابتة، الموازنات وتعدد العملات."],
    hr: ["الموارد البشرية والرواتب", "موظفون · إجازات · قسائم رواتب", "ملف كامل لكل موظف، إدارة الإجازات والوقت، الرواتب مع الاشتراكات القانونية وقسائم الرواتب."],
    procurement: ["المشتريات والمخزون", "طلبات · أوامر شراء · مستودعات", "طلبات مع الموافقات، مناقصات، أوامر شراء، مخزون متعدد المستودعات مع أرقام التشغيلة والمسلسل."],
    mrp: ["التصنيع (MRP)", "قوائم المواد · أوامر · قدرات", "قوائم المواد، أوامر الإنتاج، تخطيط القدرات ومراقبة الجودة من الإدخال حتى المنتج النهائي."],
    projects: ["المشاريع والخدمات", "مهام · وقت · موازنات", "مشاريع بمراحل وتبعيات، تتبّع الوقت، موازنات وربحية لكل عقد."],
    support: ["الدعم ومكتب الخدمة", "تذاكر · اتفاقيات خدمة · بوابة", "تذاكر بأولويات واتفاقيات خدمة، تصعيد تلقائي وبوابة عميل للتقديم والمتابعة."],
    knowledge: ["قاعدة المعرفة", "مقالات داخلية وللعملاء", "قاعدة معرفة قابلة للبحث مع اقتراح المقالات، ومحتوى مرخّص للعملاء والفرق."],
    automation: ["أتمتة العمليات", "قواعد بدون كود · مشغلات", "ابنِ أتمتة بدون برمجة: فاتورة متأخرة، مخزون منخفض، تجاوز اتفاقية الخدمة — النظام يتولى المتابعة."],
    ai: ["المساعد الذكي", "تحليلات · كتابة · توصيات", "مساعد يراقب بياناتك، ويتنبأ بالتسرب والندرة، ويكتب الإيميلات، ويشرح الحالات الشاذة."],
    compliance: ["الامتثال", "حماية البيانات · سجل التدقيق", "حماية البيانات بالتصميم، سجلات تدقيق غير قابلة للتغيير وتحكم بالوصول على كل المنصة."],
    analytics: ["التحليلات والذكاء", "لوحات · تصدير · تقارير", "لوحات لحظية لكل قسم، ربحية عبر الوحدات وتصدير إلى PDF وExcel."],
  }),
};

export const UI: Record<Locale, UiStrings> = { en: EN, fr: FR, de: DE, es: ES, zh: ZH, ar: AR };

export function uiFor(locale: Locale): UiStrings {
  return UI[locale] ?? EN;
}

export function seoDefaults(locale: Locale): SeoMeta {
  const u = uiFor(locale);
  const name = "Opseron — " + u.nav.platform.toLowerCase();
  return {
    title: "Opseron · ERP, CRM, MRP & HRM in one platform",
    description: "Opseron unifies ERP, CRM, MRP, HRM, SCM and BI on a single platform. Live in under 24 hours.",
  };
}