import type { PageContent } from "../types";

const content: PageContent = {
  home: {
    title: "Opseron — ERP, CRM, MRP y RR. HH. en una sola plataforma",
    description:
      "Opseron unifica ERP, CRM, MRP, RR. HH., SCM y BI en una única plataforma. Las cotizaciones se vuelven pedidos, los pedidos facturas — automáticamente. Operativo en menos de 24 horas, a precio de mercado medio.",
    ogTitle: "Todas las operaciones. Un solo sistema.",
    ogDesc:
      "CRM, ERP, MRP, RR. HH. y BI sobre un mismo modelo de datos. Cero reintroducción. Operativo en menos de 24 horas.",
    hero: {
      kicker: "EL SISTEMA OPERATIVO DE LA EMPRESA",
      titleA: "Todas las operaciones.",
      titleEm: "Un solo",
      titleB: "sistema.",
      sub: "Opseron unifica CRM, ERP, MRP, RR. HH., SCM y BI en una única plataforma — una cotización se vuelve un pedido, un pedido una factura, y nada se teclea jamás dos veces.",
      ctas: [
        { label: "Reservar una demo", href: "/contact" },
        { label: "Explorar la plataforma", href: "/platform" },
      ],
      note: "Sin tarjeta de crédito. Implementación en menos de 24 horas.",
      trust: [
        "Operativo en < 24 h",
        "5× más barato que las suites heredadas",
        "6 idiomas · RTL completo",
        "IA nativa en el núcleo",
      ],
    },
    console: {
      caption: "FIG. 01 — CONSOLA DE OPERACIONES EN VIVO",
      label: "CONSOLA DE OPERACIONES",
      statusLabel: "TODOS LOS SISTEMAS",
      statusValue: "NOMINAL",
      healthLabel: "SALUD DE LA SUITE",
      healthValue: "98,4 %",
      colLead: "OPORTUNIDAD",
      colPipeline: "PIPELINE",
      colDelivered: "ENTREGADO",
      kpiOrders: "PEDIDOS HOY",
      kpiRevenue: "INGRESOS (YTD)",
      kpiWip: "ÓRDENES DE FABRICACIÓN",
      kpiSlots: "CAPACIDAD",
      feedTitle: "FLUJO DE EVENTOS — TODOS LOS MÓDULOS, UNA VÍA",
      feed: [
        { time: "09:41", text: "Cotización Q-2041 aceptada · pedido creado · stock reservado" },
        { time: "09:52", text: "OF-1042 completada · productos terminados acreditados en ALM-01" },
        { time: "10:07", text: "Pedido OR-883 enviado · factura generada · impuestos aplicados" },
        { time: "10:19", text: "Factura INV-521 pagada · asiento contable · conciliado" },
        { time: "10:33", text: "Alerta de stock: SKU TEX-2201 bajo el punto de reposición · OC redactada" },
      ],
    },
    ticker: [
      "CRM", "ERP", "MRP", "HRM", "SCM", "BI", "CPQ", "FINANZAS",
      "SERVICE DESK", "COMPRAS", "FABRICACIÓN", "PROYECTOS",
    ],
    problem: {
      label: "01 — EL COSTE DE LA FRAGMENTACIÓN",
      titleA: "Ocho a doce herramientas.",
      titleEm: "Ninguna",
      titleB: "las conecta.",
      lede: "La mayoría de las empresas funcionan con retazos: un software de contabilidad, un CRM, una herramienta de RR. HH., hojas de cálculo que lo mantienen todo unido. Los datos se copian a mano, las decisiones se basan en cifras obsoletas y cada suscripción se suma en silencio.",
      items: [
        {
          title: "Los datos viven en silos",
          desc: "El CRM tiene una versión del cliente, el libro mayor otra, el inventario una tercera. Nadie ve el cuadro completo.",
        },
        {
          title: "Todo se teclea dos veces",
          desc: "La misma cotización se vuelve pedido, luego factura, luego asiento — reintroducida cada vez por una persona.",
        },
        {
          title: "Las decisiones usan cifras obsoletas",
          desc: "Los informes se arman en Excel a fin de mes. Cuando están listos, describen el mes pasado.",
        },
        {
          title: "Las suscripciones se acumulan",
          desc: "Ocho a doce herramientas cuestan más que una suite completa — antes incluso de pagar las integraciones que funcionan a medias.",
        },
      ],
      stats: [
        { value: "8–12", label: "herramientas reemplazadas por una plataforma" },
        { value: "40 %", label: "del tiempo operativo perdido en reintroducción" },
        { value: "5×", label: "más barato que las suites empresariales heredadas" },
        { value: "<24 h", label: "de la compra a la primera factura" },
      ],
    },
    chain: {
      label: "02 — CONECTADO POR DISEÑO",
      titleA: "Acepta la cotización.",
      titleEm: "Todo lo demás",
      titleB: "sigue.",
      lede: "Opseron es un único modelo de datos envuelto en un bus de eventos. Cuando algo sucede en un módulo, todos los demás ya lo saben — sin trabajos de sincronización, sin middleware, sin doble entrada.",
      steps: [
        {
          title: "Cotización aceptada",
          desc: "Se crea un pedido, se reserva el stock y el pipeline se actualiza solo.",
          auto: "AUTOMÁTICO",
        },
        {
          title: "Pedido entregado",
          desc: "Se genera una factura con las reglas fiscales correctas y el inventario se descuenta en el mismo instante.",
          auto: "AUTOMÁTICO",
        },
        {
          title: "Factura pagada",
          desc: "Se contabiliza el asiento, se abre la conciliación bancaria y se actualiza la salud del cliente.",
          auto: "AUTOMÁTICO",
        },
        {
          title: "Contrato renovado",
          desc: "La facturación recurrente continúa, el SLA de soporte se reinicia y el equipo de cuentas recibe aviso.",
          auto: "AUTOMÁTICO",
        },
      ],
      footer: "Sin integraciones que configurar. Sin scripts que mantener. La cadena es la plataforma.",
    },
    modules: {
      label: "03 — VEINTICUATRO MÓDULOS, UN SOLO MODELO DE DATOS",
      titleA: "Una plataforma, construida como un",
      titleEm: "sistema",
      titleB: "completo.",
      lede: "Cada módulo comparte los mismos clientes, productos, equipos y eventos. Esa es la diferencia entre una colección de herramientas y un sistema operativo para tu empresa.",
      cta: { label: "Ver todas las funciones", href: "/features" },
    },
    dark: {
      label: "04 — TIEMPO REAL POR DEFECTO",
      titleA: "Las reacciones ocurren en",
      titleEm: "milisegundos,",
      titleB: "no de la noche a la mañana.",
      lede: "Una empresa moderna no espera el lote nocturno. Opseron es orientado a eventos en su núcleo — cada cambio es visible de inmediato para todos los que lo necesitan.",
      cards: [
        {
          num: "01",
          title: "Copiloto IA",
          desc: "Un asistente que vive dentro de tus datos. Señala el cliente a punto de irse, el stock que se agotará en tres semanas, la oportunidad que no cerrará.",
          bullets: ["Alertas predictivas en todos los módulos", "Redacta correos, propuestas, resúmenes", "Se conecta a 5 proveedores de IA"],
        },
        {
          num: "02",
          title: "Automatización de procesos",
          desc: "Reglas sin código que gestionan tus seguimientos: las facturas impagadas se reclaman, el stock bajo se repone, los SLA incumplidos se escalan — por el sistema, no por una persona.",
          bullets: ["Constructor visual, cero código", "Disparadores en cualquier evento", "Historial de ejecución completo"],
        },
        {
          num: "03",
          title: "Núcleo orientado a eventos",
          desc: "Kafka y WebSockets bajo el capó. Dos personas editando el mismo registro se detectan en vivo; cada usuario ve los cambios sin recargar.",
          bullets: ["Notificaciones en tiempo real", "Detección y resolución de conflictos", "Auditoría de eventos por acción"],
        },
      ],
    },
    why: {
      label: "05 — LOS NÚMEROS",
      titleA: "Nivel empresarial.",
      titleEm: "Precio",
      titleB: "de mercado medio.",
      lede: "Las suites heredadas facturan su pila por módulo. Opseron factura la plataforma. Esta es la comparación, por usuario y por mes.",
      table: {
        head: ["PLATAFORMA", "PRECIO / USUARIO / MES", "SUITE COMPLETA", "PUESTA EN MARCHA"],
        rows: [
          { name: "Opseron", price: "Undefined", suite: "Sí", deploy: "< 24 h", highlight: true },
          { name: "Odoo Standard", price: "31 $", suite: "Parcial", deploy: "1–4 semanas" },
          { name: "HubSpot Sales Pro", price: "100 $", suite: "Solo CRM", deploy: "Días" },
          { name: "Microsoft Dynamics", price: "110 $", suite: "Sí", deploy: "2–6 meses" },
          { name: "SAP S/4HANA Cloud", price: "150–180 $", suite: "Sí", deploy: "6–18 meses" },
          { name: "Salesforce Enterprise", price: "165 $", suite: "Solo CRM", deploy: "2–6 meses" },
        ],
      },
      note: "Precios públicos publicados, por usuario y por mes, para ediciones de mercado medio comparables. Los resultados pueden variar — normalmente a nuestro favor.",
    },
    blog: {
      label: "06 — DEL BLOG",
      title: "Notas sobre dirigir una empresa.",
      viewAll: "Todos los artículos",
    },
    cta: {
      kicker: "LISTO CUANDO TÚ LO ESTÉS",
      titleA: "Haz funcionar toda la empresa en",
      titleEm: "un solo",
      titleB: "sistema.",
      sub: "Véanlo con sus propios datos en 30 minutos. Implementación en menos de 24 horas.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Hablar con ventas", href: "/contact" },
    },
  },

  platform: {
    title: "Plataforma — datos unificados, núcleo en tiempo real | Opseron",
    description:
      "Opseron es un único modelo de datos envuelto en un bus de eventos: una plataforma donde CRM, ERP, MRP, RR. HH. y BI comparten clientes, productos y eventos en tiempo real.",
    ogTitle: "Un modelo de datos. Núcleo orientado a eventos.",
    ogDesc:
      "Cada módulo comparte los mismos clientes, productos, equipos y eventos — en tiempo real.",
    hero: {
      kicker: "LA PLATAFORMA",
      titleA: "No es una colección de herramientas.",
      titleEm: "Es un sistema operativo",
      titleB: "para tu empresa.",
      sub: "Opseron es un único modelo de datos envuelto en un bus de eventos. Cuando algo sucede en cualquier módulo, todos los demás ya lo saben.",
      ctas: [
        { label: "Reservar una demo", href: "/contact" },
        { label: "Ver las funciones", href: "/features" },
      ],
    },
    pillars: {
      label: "CUATRO PRINCIPIOS",
      title: "Construida como funcionan las operaciones reales",
      lede: "Cada decisión de arquitectura responde a una pregunta: ¿esto elimina reintroducción, o la añade?",
      items: [
        {
          title: "Un único modelo de datos",
          desc: "Clientes, productos, equipos y documentos se definen una vez y se comparten en todas partes. Sin maestros duplicados, sin conciliaciones.",
        },
        {
          title: "Núcleo orientado a eventos",
          desc: "Un bus de eventos tipado conecta todos los módulos. Las acciones se encadenan automáticamente — cotización a pedido a factura a asiento.",
        },
        {
          title: "Tiempo real por defecto",
          desc: "Cada cambio fluye hacia quienes lo necesitan. La detección de conflictos es en vivo. Los informes describen el presente, no el mes pasado.",
        },
        {
          title: "Abierto en todas partes",
          desc: "Una API REST completa, webhooks y un sistema de plugins. Tus datos son tuyos — exporta todo, integra lo que sea.",
        },
      ],
    },
    arch: {
      label: "CÓMO ENCAJA TODO",
      titleA: "Cuatro capas,",
      titleEm: "una única",
      titleB: "fuente de verdad.",
      lede: "Del navegador a la base de datos, cada capa está diseñada para que los datos se escriban una vez y se confíe en ellos en todas partes.",
      layers: [
        {
          title: "Aplicaciones",
          desc: "Veinticuatro módulos — CRM, finanzas, MRP, RR. HH., proyectos, soporte y más — en una interfaz común y un modelo de permisos compartido.",
        },
        {
          title: "Servicios",
          desc: "Servicios modulares detrás de una única API pública. Cada dominio posee sus datos; cada llamada se autoriza y se audita.",
        },
        {
          title: "Datos y eventos",
          desc: "Un esquema relacional único con un bus de eventos entre dominios. Los flujos Kafka alimentan notificaciones, analítica y automatización.",
        },
        {
          title: "Infraestructura",
          desc: "En tu nube o en la nuestra, en la región que elijas. Copias, monitorización y actualizaciones de seguridad las gestiona la plataforma.",
        },
      ],
    },
    realtime: {
      label: "EL BUS DE EVENTOS",
      title: "Todo está conectado con todo",
      lede: "Se acepta una cotización y se crea un pedido. Se envía, sale una factura. Se paga, se contabiliza el asiento. Sin scripts, sin lotes, sin traspasos manuales.",
      bullets: [
        "Cotización aceptada → pedido + reserva de stock",
        "Pedido enviado → factura + descuento de inventario",
        "Factura pagada → asiento + conciliación",
        "Empleado contratado → expediente + elegibilidad de nómina",
        "SLA incumplido → escalado + notificación",
      ],
    },
    modules: {
      label: "LOS MÓDULOS",
      title: "Veinticuatro módulos. Un solo sistema.",
      lede: "Cada uno es profundo por sí solo. Juntos marcan la diferencia entre un software y un sistema operativo.",
      cta: { label: "Ver todas las funciones", href: "/features" },
    },
    global: {
      label: "HECHO PARA TODO EL MUNDO",
      title: "Tu empresa, en tu idioma",
      lede: "Opseron incluye seis idiomas de interfaz, soporte RTL completo, multimoneda y multi-entidad — una plataforma puede operar un grupo en tres continentes.",
      items: [
        {
          title: "Seis idiomas, RTL completo",
          desc: "English, Français, Deutsch, Español, 中文 y العربية — incluido el diseño de derecha a izquierda completo para el árabe.",
        },
        {
          title: "Multi-entidad y multi-sucursal",
          desc: "Varias entidades en una sola instancia con datos totalmente aislados, informes consolidados y permisos por sucursal.",
        },
        {
          title: "Multimoneda",
          desc: "Transacciones en cualquier moneda con tipos configurables, valores por defecto por entidad y consolidación en tiempo real.",
        },
        {
          title: "Residencia de datos a tu elección",
          desc: "Alojamiento en la región que exija tu cumplimiento. Tus datos son tuyos — expórtalos cuando quieras, en formatos abiertos.",
        },
      ],
    },
    cta: {
      kicker: "VÉLA REACCIONAR",
      titleA: "Mira cómo la cadena",
      titleEm: "reacciona",
      titleB: "en vivo.",
      sub: "Una demo de 30 minutos, con tus escenarios, a tu ritmo.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Comparar precios", href: "/pricing" },
    },
  },

  features: {
    title: "Funciones — todos los módulos de la plataforma Opseron",
    description:
      "CRM, cotizaciones y CPQ, finanzas, RR. HH. y nómina, compras e inventario, fabricación (MRP), proyectos, soporte, IA y automatización — todo en una plataforma.",
    ogTitle: "Veinticuatro módulos, una plataforma.",
    ogDesc: "Del primer lead al último asiento — todas las operaciones en un sistema.",
    hero: {
      kicker: "LAS FUNCIONES",
      titleA: "Profundo en cada dominio.",
      titleEm: "Unidos",
      titleB: "en un sistema.",
      sub: "Cada módulo es serio por sí solo. Juntos comparten un modelo de datos — es lo que hace que toda la empresa funcione como una unidad.",
      ctas: [
        { label: "Reservar una demo", href: "/contact" },
        { label: "Ver la plataforma", href: "/platform" },
      ],
    },
    groups: [
      {
        id: "crm-sales",
        num: "01",
        title: "CRM y Ventas",
        desc: "Del primer contacto al contrato firmado — con el contexto que gana tratos.",
        items: [
          "Captura de leads desde cualquier fuente: web, teléfono, email, evento, redes",
          "Pipeline con etapas, responsables y pronósticos ponderados por probabilidad",
          "Scoring de comportamiento que te dice a quién llamar hoy",
          "Territorios y equipos con acceso por roles",
          "Puntuaciones de salud del cliente con señales de abandono",
          "Recomendaciones IA para la próxima mejor acción en cada trato",
        ],
      },
      {
        id: "cpq-quotations",
        num: "02",
        title: "Cotizaciones y CPQ",
        desc: "Cotizaciones profesionales en minutos, aprobadas y firmadas sin salir de la plataforma.",
        items: [
          "Constructor de cotizaciones con reglas de precio, descuento y margen",
          "Flujos de aprobación con umbrales configurables",
          "Firma electrónica y seguimiento de lecturas (quién, cuándo, desde dónde)",
          "Reglas CPQ: inclusiones, exclusiones, recomendaciones",
          "Analítica de ganados/perdidos con ciclo y conversión",
          "Historial versionado de cada revisión",
        ],
      },
      {
        id: "finance",
        num: "03",
        title: "Finanzas y Contabilidad",
        desc: "Un libro mayor completo, sincronizado automáticamente con el resto de la empresa.",
        items: [
          "Plan contable completo con asientos",
          "Facturación a clientes con seguimiento de pagos",
          "Facturas de proveedores y pagos",
          "Conciliación bancaria automática",
          "Activos fijos con depreciación automática",
          "Presupuestos anuales con desviación en tiempo real",
          "Gastos con circuito de aprobación",
          "Multimoneda con tipos de cambio configurables",
          "Asientos recurrentes y centros de coste/beneficio",
        ],
      },
      {
        id: "hr-payroll",
        num: "04",
        title: "RR. HH. y Nómina",
        desc: "Del contrato al recibo de nómina — un expediente de empleado, sin duplicados.",
        items: [
          "Expediente completo: contrato, puesto, responsable, historial",
          "Vacaciones con saldos y reglas de devengo",
          "Registro de tiempo y asistencia",
          "Nómina con cotizaciones y deducciones legales",
          "Recibos de salario y portal de autoservicio",
          "Reclutamiento: ofertas, candidatos, pipeline de entrevistas",
          "Evaluaciones de desempeño y objetivos individuales",
        ],
      },
      {
        id: "procurement-inventory",
        num: "05",
        title: "Compras e Inventario",
        desc: "Comprar bien, almacenar con inteligencia, trazarlo todo.",
        items: [
          "Solicitudes de compra con circuito de aprobación",
          "Licitaciones a varios proveedores con comparación",
          "Órdenes de compra con seguimiento de entregas parciales",
          "Inventario multi-almacén con ubicaciones precisas",
          "Trazabilidad por lote y número de serie",
          "Coste real de inventario con FIFO",
          "Pronósticos de demanda que avisan antes de la rotura de stock",
          "Evaluación de proveedores: calidad, plazos, precio",
        ],
      },
      {
        id: "mrp-manufacturing",
        num: "06",
        title: "Fabricación (MRP)",
        desc: "Planificar, producir y controlar calidad — de la lista de materiales al producto terminado.",
        items: [
          "Listas de materiales con mermas, rendimiento y sustitutivos",
          "Órdenes de fabricación con ciclo de vida e historial completo",
          "Planificación de capacidad en centros de trabajo y calendarios",
          "Necesidades de material calculadas desde los pedidos de clientes",
          "Control de calidad con planes de inspección, NCR y CAPA",
          "Coste de producción: materiales, mano de obra, gastos generales",
          "Descuento de inventario y entrada de productos terminados al cierre",
        ],
      },
      {
        id: "projects-services",
        num: "07",
        title: "Proyectos y Servicios",
        desc: "Entregar a tiempo, dentro del presupuesto — y conocer el margen real.",
        items: [
          "Proyectos con hitos, tareas y dependencias",
          "Registro de tiempo por miembro y tarea",
          "Presupuestos con coste real vs. planificado",
          "Rentabilidad por proyecto, cliente o línea de servicio",
          "Conversión automática de oportunidades ganadas en proyectos",
          "Planificación de recursos en todo el portafolio",
        ],
      },
      {
        id: "support-knowledge",
        num: "08",
        title: "Soporte y Conocimiento",
        desc: "Resolver rápido, escalar automáticamente y dejar que los clientes se ayuden solos.",
        items: [
          "Tickets con prioridades y seguimiento de SLA",
          "Escalado automático con detección de incumplimiento",
          "Portal de cliente: enviar y seguir sin cuenta",
          "Base de conocimiento interna y externa con búsqueda inteligente",
          "Artículos sugeridos para resolver más rápido",
          "Analítica SLA y métricas de primera respuesta",
        ],
      },
      {
        id: "marketing",
        num: "09",
        title: "Marketing",
        desc: "Campañas que alimentan el pipeline — medidas, no adivinadas.",
        items: [
          "Campañas de email con seguimiento de aperturas, clics y bajas",
          "Pruebas A/B que eligen el mejor mensaje por ti",
          "Scoring automático de leads por comportamiento y perfil",
          "Secuencias de automatización: el correo correcto en el día correcto",
          "Listas de exclusión para cumplimiento",
          "Informes de atribución multi-touch",
        ],
      },
      {
        id: "ai-automation",
        num: "10",
        title: "IA y Automatización",
        desc: "La plataforma gestiona el seguimiento; tu equipo conserva el criterio.",
        items: [
          "Copiloto IA en todos los módulos, 5 proveedores disponibles",
          "Alertas proactivas: riesgo de abandono, roturas, ganancias improbables",
          "Constructor visual de flujos sin código con disparadores de cualquier evento",
          "Historial completo de cada automatización",
          "Redacción de correos, propuestas y resúmenes",
          "Detección de anomalías y explicaciones en lenguaje claro",
        ],
      },
      {
        id: "compliance-security",
        num: "11",
        title: "Cumplimiento y Seguridad",
        desc: "Protección de datos por diseño, auditoría por defecto.",
        items: [
          "Acceso basado en roles en cada módulo y registro",
          "Aislamiento por fila según entidad y sucursal",
          "Registros de auditoría inmutables y a prueba de manipulaciones",
          "Protección de datos lista para RGPD y regímenes equivalentes",
          "Cifrado en tránsito y en reposo",
          "Exporta tus datos cuando quieras, en formatos abiertos",
        ],
      },
      {
        id: "analytics-reports",
        num: "12",
        title: "Analítica y BI",
        desc: "Paneles que describen el presente — entre módulos por defecto.",
        items: [
          "Paneles en tiempo real por departamento",
          "Rentabilidad entre módulos: ventas + proyectos + soporte + costes",
          "Biblioteca de KPIs para ventas, finanzas, producción y soporte",
          "Exportación PDF y Excel en cada informe",
          "Paneles personalizados por rol",
          "Widgets componibles por espacio de trabajo",
        ],
      },
    ],
    cta: {
      kicker: "VÉLO CON TUS DATOS",
      titleA: "Cada función es mejor",
      titleEm: "en conjunto",
      titleB: "que aislada.",
      sub: "Ve los módulos trabajando como un solo sistema en 30 minutos.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Comparar precios", href: "/pricing" },
    },
  },

  pricing: {
    title: "Precios — suite completa, una plataforma | Opseron",
    description:
      "ERP, CRM, MRP y RR. HH. de nivel empresarial. Sin venta por módulo. Operativo en menos de 24 horas.",
    ogTitle: "Nivel empresarial. Una plataforma.",
    ogDesc: "Suite completa. Sin venta por módulo.",
    hero: {
      kicker: "PRECIOS",
      titleA: "Una plataforma,",
      titleEm: "un precio",
      titleB: "justo.",
      sub: "Sin listas de precios por módulo. Sin ventas por función. Pagas por usuario y tienes la plataforma.",
      ctas: [
        { label: "Reservar una demo", href: "/contact" },
        { label: "Hablar con ventas", href: "/contact" },
      ],
      note: "Todos los precios en USD, por usuario y mes. Facturación anual. Onboarding gratuito.",
    },
    tiers: [
      {
        name: "Essentials",
        price: "Undefined",
        unit: "por usuario / mes",
        tagline: "Para equipos que necesitan finanzas, inventario y RR. HH. en un solo lugar.",
        features: [
          "Finanzas y contabilidad",
          "Inventario y compras",
          "Expedientes RR. HH. y vacaciones",
          "Paneles e informes",
          "Soporte por email",
        ],
        cta: { label: "Reservar una demo", href: "/contact", variant: "ghost" },
      },
      {
        name: "Growth",
        price: "Undefined",
        unit: "por usuario / mes",
        tagline: "La suite completa. Todos los módulos, un sistema. La elección por defecto.",
        features: [
          "Todo lo de Essentials",
          "CRM, cotizaciones y marketing",
          "Fabricación (MRP) y proyectos",
          "Service desk y base de conocimiento",
          "Copiloto IA y automatización",
          "API, webhooks e integraciones",
          "Soporte prioritario",
        ],
        cta: { label: "Reservar una demo", href: "/contact" },
        featured: true,
      },
      {
        name: "Enterprise",
        price: "A medida",
        unit: "contrato anual",
        tagline: "Para grupos y sectores regulados con requisitos especiales.",
        features: [
          "Todo lo de Growth",
          "Consolidación multi-entidad",
          "Residencia de datos en tu región",
          "Integraciones y plugins a medida",
          "Soporte dedicado y SLA",
          "Opciones de implantación on-premise",
        ],
        cta: { label: "Hablar con ventas", href: "/contact", variant: "ghost" },
      },
    ],
    compare: {
      label: "LA COMPARACIÓN",
      title: "Lo que realmente pagas",
      lede: "Precios públicos publicados para ediciones de mercado medio comparables, por usuario y mes.",
      head: ["PLATAFORMA", "PRECIO / USUARIO / MES", "SUITE COMPLETA", "PUESTA EN MARCHA", "IA NATIVA"],
      rows: [
        ["Opseron", "Undefined", "Sí", "< 24 h", "Sí"],
        ["Odoo Standard", "31 $", "Parcial", "1–4 semanas", "No"],
        ["HubSpot Sales Pro", "100 $", "Solo CRM", "Días", "Parcial"],
        ["Microsoft Dynamics", "110 $", "Sí", "2–6 meses", "Parcial"],
        ["SAP S/4HANA Cloud", "150–180 $", "Sí", "6–18 meses", "Parcial"],
        ["Salesforce Enterprise", "165 $", "Solo CRM", "2–6 meses", "Parcial"],
      ],
    },
    questions: {
      label: "PREGUNTAS FRECUENTES",
      title: "Las que se hacen antes de cada contrato",
      items: [
        {
          q: "¿Hay prueba gratuita?",
          a: "Sí. Reserva una demo y el mismo día preparamos un sandbox con tus escenarios. Tú decides la duración; la mayoría de los equipos valida en dos semanas.",
        },
        {
          q: "¿Qué tan rápido es el despliegue realmente?",
          a: "Los despliegues estándar entran en producción en menos de 24 horas — importación de datos, usuarios, permisos y formación incluidos. Las migraciones complejas tardan más y se planifican contigo.",
        },
        {
          q: "¿Podemos migrar nuestros datos actuales?",
          a: "Sí. Importamos desde Excel, CSV y formatos comunes, y aportamos herramientas de mapeo para datos de otros ERP y CRM.",
        },
        {
          q: "¿Dónde se alojan nuestros datos?",
          a: "Donde lo exija tu cumplimiento. Operamos en varias regiones y ofrecemos residencia elegida por el cliente y opciones on-premise a nivel Enterprise.",
        },
        {
          q: "¿Pagamos extra por módulos?",
          a: "No. Cada plan incluye toda la plataforma. Cobramos por usuario, no por función — crecer nunca debería significar renegociar el contrato.",
        },
      ],
    },
    cta: {
      kicker: "SIN COMPROMISO",
      titleA: "Empieza con una",
      titleEm: "demo,",
      titleB: "quédate por el sistema.",
      sub: "30 minutos, tus escenarios, sin presión comercial. Operativo en menos de 24 horas si te gusta.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Preguntas frecuentes", href: "/pricing#questions" },
    },
  },

  solutions: {
    manufacturing: {
      title: "ERP y MRP para fabricantes | Opseron",
      description:
        "Listas de materiales, órdenes de fabricación, capacidad, calidad y trazabilidad — una plataforma de fabricación que también gestiona finanzas, RR. HH. y ventas. Operativa en menos de 24 horas.",
      ogTitle: "La fabricación funciona con un sistema.",
      ogDesc: "MRP, calidad, finanzas y ventas — por fin juntas.",
      hero: {
        kicker: "SOLUCIÓN — FABRICACIÓN",
        titleA: "De la lista de materiales al",
        titleEm: "producto terminado,",
        titleB: "un sistema.",
        sub: "Planifica materiales desde los pedidos de clientes, ordena la capacidad, sigue las órdenes de fabricación, controla la calidad — y deja que la misma plataforma facture, pague e informe.",
        ctas: [
          { label: "Reservar una demo", href: "/contact" },
          { label: "Ver las funciones", href: "/features#mrp-manufacturing" },
        ],
      },
      challenges: {
        label: "EL DOLOR",
        title: "Dónde suele romperse la fabricación",
        lede: "Los datos de producción viven en una hoja de cálculo, el coste en contabilidad y las ventas en un CRM. El resultado es el mismo en todas partes.",
        items: [
          {
            title: "Las faltas de material llegan por sorpresa",
            desc: "Nadie conecta los pedidos de clientes con el stock, así que se compra sobre la marcha.",
          },
          {
            title: "La capacidad es una conjetura",
            desc: "Los centros de trabajo se planifican en reuniones y pizarras, no contra la carga real.",
          },
          {
            title: "Los costes se descubren después del mes",
            desc: "Cuando cierra la contabilidad, la imagen del margen ya es incorrecta.",
          },
          {
            title: "La calidad es papeleo",
            desc: "Las no conformidades viven en correos y las acciones correctivas desaparecen.",
          },
        ],
      },
      how: {
        label: "CÓMO AYUDA OPSERON",
        title: "La cadena del pedido al coste",
        lede: "Cuando se confirma un pedido de cliente, el plan de materiales, las órdenes de fabricación y los costes responden — automáticamente.",
        items: [
          {
            module: "MRP",
            points: [
              "Necesidades de material calculadas desde pedidos reales",
              "Planificación de capacidad por centro de trabajo, con calendario",
              "Órdenes de fabricación con ciclo de vida e historial",
              "Coste de producción: materiales, mano de obra, gastos generales",
            ],
          },
          {
            module: "Calidad",
            points: [
              "Planes de inspección en las operaciones",
              "NCR y CAPA con flujos de estado",
              "Métricas de calidad y Pareto de defectos",
              "Trazabilidad por lote y número de serie",
            ],
          },
          {
            module: "Finanzas",
            points: [
              "Coste de inventario (FIFO) sincronizado con movimientos",
              "La entrada de productos terminados acredita stock automáticamente",
              "Facturas de proveedores casadas con órdenes de compra",
              "Margen real por producto: coste contra ventas",
            ],
          },
          {
            module: "Ventas y CRM",
            points: [
              "Entrada de pedidos con verificación de stock y compromiso",
              "Fechas prometidas informadas por capacidad",
              "Cotizaciones que se vuelven pedidos sin reintroducción",
            ],
          },
        ],
      },
      outcomes: {
        label: "QUÉ CAMBIA",
        title: "El mes después de la puesta en marcha",
        items: [
          "Las alertas de falta llegan semanas antes del desabastecimiento",
          "Los centros de trabajo se planifican contra la carga real",
          "El coste y el margen del producto son visibles en cualquier momento",
          "Cada no conformidad llega hasta una acción correctiva",
          "Finanzas cierra con los datos de producción ya dentro",
        ],
      },
      stats: [
        { value: "<24 h", label: "para un MRP + ERP funcionando" },
        { value: "0", label: "hojas de cálculo en el bucle de producción" },
        { value: "5×", label: "más barato que las suites heredadas" },
      ],
      other: {
        label: "SOLUCIONES RELACIONADAS",
        title: "También para ti",
        items: [
          {
            title: "Distribución y mayoristas",
            desc: "Inventario multi-almacén, lotes y pedidos que se vuelven facturas.",
            cta: { label: "Explorar distribución", href: "/solutions/distribution" },
          },
          {
            title: "Servicios profesionales",
            desc: "Proyectos, tiempo y rentabilidad para consultoras y ESN.",
            cta: { label: "Explorar servicios", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "LA PLANTA CONOCE AL LIBRO MAYOR",
        titleA: "Haz funcionar la planta y",
        titleEm: "los libros",
        titleB: "con un sistema.",
        sub: "Ve la cadena MRP en vivo en 30 minutos.",
        primary: { label: "Reservar una demo", href: "/contact" },
        secondary: { label: "Ver precios", href: "/pricing" },
      },
    },

    distribution: {
      title: "ERP de distribución — mayoristas y multi-almacén | Opseron",
      description:
        "Inventario multi-almacén, órdenes de compra, lotes y trazabilidad, más facturación y gestión de cobros — una plataforma para mayoristas. Operativa en menos de 24 horas.",
      ogTitle: "Distribución sin remiendos.",
      ogDesc: "Almacenes, pedidos y facturas — un solo sistema.",
      hero: {
        kicker: "SOLUCIÓN — DISTRIBUCIÓN Y MAYORISTAS",
        titleA: "Muchos almacenes.",
        titleEm: "Una única",
        titleB: "fuente de verdad.",
        sub: "Solicitudes, licitaciones, órdenes de compra, stock multi-almacén, trazabilidad por lote — y facturación que sigue al pedido automáticamente.",
        ctas: [
          { label: "Reservar una demo", href: "/contact" },
          { label: "Ver las funciones", href: "/features#procurement-inventory" },
        ],
      },
      challenges: {
        label: "EL DOLOR",
        title: "Dónde suele romperse la distribución",
        lede: "El stock en un sistema, los pedidos en otro y la contabilidad en un tercero del todo.",
        items: [
          {
            title: "Los almacenes no se ven entre sí",
            desc: "La precisión del stock depende de quién actualizó la hoja por última vez.",
          },
          {
            title: "Pedidos y facturas se teclean dos veces",
            desc: "Cada pedido se vuelve factura a mano — con los errores que eso implica.",
          },
          {
            title: "La trazabilidad es un rastro de papel",
            desc: "Encontrar un lote o número de serie después lleva horas.",
          },
          {
            title: "Comprar es reactivo",
            desc: "Los puntos de reposición son corazonadas, no señales.",
          },
        ],
      },
      how: {
        label: "CÓMO AYUDA OPSERON",
        title: "Comprar, almacenar, vender, facturar — en un bucle",
        lede: "Cada movimiento actualiza stock, coste y libro mayor en la misma transacción.",
        items: [
          {
            module: "Compras e Inventario",
            points: [
              "Stock multi-almacén con ubicaciones precisas",
              "Trazabilidad por lote y número de serie",
              "Puntos de reposición y alertas automáticas de falta",
              "Licitaciones con comparación automática de ofertas",
            ],
          },
          {
            module: "Comercio",
            points: [
              "Pedidos con seguimiento de entregas parciales",
              "Pedido a factura sin reintroducción",
              "Devoluciones tramitadas con limpieza",
              "Listas de precios y descuentos por volumen y cliente",
            ],
          },
          {
            module: "Finanzas",
            points: [
              "Facturación a clientes con seguimiento de pagos",
              "Facturas de proveedores casadas con órdenes de compra",
              "Coste FIFO que nunca se desvía del libro mayor",
              "Automatización de reclamaciones de impagos",
            ],
          },
          {
            module: "Ventas y CRM",
            points: [
              "Historial de cliente con puntuaciones de salud",
              "Cotizaciones convertidas en pedidos con un clic",
              "Pipelines por territorio y equipo",
            ],
          },
        ],
      },
      outcomes: {
        label: "QUÉ CAMBIA",
        title: "El mes después de la puesta en marcha",
        items: [
          "La precisión del stock deja de depender de la memoria",
          "Las facturas aparecen cuando salen los pedidos — automáticamente",
          "Un número de lote se encuentra en segundos, no horas",
          "Las alertas de stock bajo generan borradores de compra",
          "La gestión de cobros se sigue a sí misma",
        ],
      },
      stats: [
        { value: "0", label: "reintroducción entre pedido y factura" },
        { value: "<24 h", label: "para un ERP de distribución funcionando" },
        { value: "5×", label: "más barato que las suites heredadas" },
      ],
      other: {
        label: "SOLUCIONES RELACIONADAS",
        title: "También para ti",
        items: [
          {
            title: "Fabricación",
            desc: "Listas de materiales, órdenes y capacidad para productores-distribuidores.",
            cta: { label: "Explorar fabricación", href: "/solutions/manufacturing" },
          },
          {
            title: "Retail y e-commerce",
            desc: "Puntos de venta y canales online sobre el mismo stock.",
            cta: { label: "Explorar retail", href: "/solutions/retail" },
          },
        ],
      },
      cta: {
        kicker: "UN BUCLE, DE PUNTA A PUNTA",
        titleA: "Compra, almacena, vende y",
        titleEm: "factura",
        titleB: "en un bucle.",
        sub: "Vélo con tu catálogo de productos en 30 minutos.",
        primary: { label: "Reservar una demo", href: "/contact" },
        secondary: { label: "Ver precios", href: "/pricing" },
      },
    },

    services: {
      title: "ERP para servicios profesionales y consultoría | Opseron",
      description:
        "Proyectos, registro de tiempo, presupuestos y rentabilidad — con CRM, facturación y RR. HH. alrededor. Una plataforma para consultoras, agencias y ESN.",
      ogTitle: "Los servicios viven de proyectos — y de márgenes.",
      ogDesc: "Proyectos, tiempo, presupuestos y facturas en un sistema.",
      hero: {
        kicker: "SOLUCIÓN — SERVICIOS PROFESIONALES",
        titleA: "Cada hora,",
        titleEm: "cada margen,",
        titleB: "contabilizado.",
        sub: "Proyectos con hitos y presupuestos, registro de tiempo que alimenta la facturación y rentabilidad por cliente y por servicio.",
        ctas: [
          { label: "Reservar una demo", href: "/contact" },
          { label: "Ver las funciones", href: "/features#projects-services" },
        ],
      },
      challenges: {
        label: "EL DOLOR",
        title: "Dónde suelen romperse los servicios",
        lede: "El trabajo ocurre en una herramienta, la facturación en otra, y nadie conoce el margen real hasta la revisión anual.",
        items: [
          {
            title: "El tiempo se recoge, no se captura",
            desc: "Las hojas de horas llegan tarde y se corrigen de memoria.",
          },
          {
            title: "Facturar es una carrera mensual",
            desc: "Las facturas se arman desde notas y cadenas de correos.",
          },
          {
            title: "Los márgenes son un misterio",
            desc: "Costes, tiempo e ingresos viven en lugares distintos.",
          },
          {
            title: "Talento y pipeline no se hablan",
            desc: "Los planes de contratación ignoran la previsión de entrega.",
          },
        ],
      },
      how: {
        label: "CÓMO AYUDA OPSERON",
        title: "De la oportunidad al margen — conectado",
        lede: "Una oportunidad ganada se vuelve proyecto. El tiempo registrado se vuelve factura. Costes e ingresos se reúnen en un solo número de margen.",
        items: [
          {
            module: "Proyectos",
            points: [
              "Hitos, tareas y dependencias",
              "Registro de tiempo por tarea, miembro y proyecto",
              "Presupuestos con real vs. planificado",
              "Conversión automática de tratos ganados en proyectos",
            ],
          },
          {
            module: "Finanzas",
            points: [
              "Facturación impulsada por hojas de horas",
              "Aprobación y reembolso de gastos",
              "Rentabilidad por proyecto, cliente y línea de servicio",
              "Multimoneda para servicios transfronterizos",
            ],
          },
          {
            module: "RR. HH.",
            points: [
              "Visibilidad de utilización por consultor",
              "Vacaciones planificadas contra proyectos",
              "Desempeño y objetivos ligados a la entrega",
            ],
          },
          {
            module: "CRM y CPQ",
            points: [
              "Pipeline de oportunidades con pronósticos",
              "Cotizaciones con precios por esfuerzo y tarifa",
              "Seguimiento de renovaciones de contratos de servicio",
            ],
          },
        ],
      },
      outcomes: {
        label: "QUÉ CAMBIA",
        title: "El trimestre después de la puesta en marcha",
        items: [
          "Las facturas salen la misma semana que se registra el tiempo",
          "El margen es visible por servicio, cualquier día",
          "La utilización impulsa las decisiones de personal",
          "Los contratos se renuevan a tiempo, seguidos automáticamente",
          "Finanzas cierra en días, no semanas",
        ],
      },
      stats: [
        { value: "1", label: "sistema para proyectos, tiempo y facturación" },
        { value: "0", label: "carrera mensual por facturar" },
        { value: "5×", label: "más barato que las suites heredadas" },
      ],
      other: {
        label: "SOLUCIONES RELACIONADAS",
        title: "También para ti",
        items: [
          {
            title: "Retail y e-commerce",
            desc: "Ventas directas y online en la misma plataforma.",
            cta: { label: "Explorar retail", href: "/solutions/retail" },
          },
          {
            title: "Distribución y mayoristas",
            desc: "Flujos de pedidos e inventario que alimentan el libro mayor.",
            cta: { label: "Explorar distribución", href: "/solutions/distribution" },
          },
        ],
      },
      cta: {
        kicker: "HORAS DENTRO, MARGEN FUERA",
        titleA: "Registra las horas.",
        titleEm: "Conoce",
        titleB: "el margen.",
        sub: "Ve la cadena de servicios en vivo en 30 minutos.",
        primary: { label: "Reservar una demo", href: "/contact" },
        secondary: { label: "Ver precios", href: "/pricing" },
      },
    },

    retail: {
      title: "ERP retail y e-commerce — un stock, todos los canales | Opseron",
      description:
        "Punto de venta, pedidos online, inventario y facturación en una plataforma. Concilia canales, pronostica demanda y atiende clientes sin reintroducción.",
      ogTitle: "Todos los canales. Un solo stock.",
      ogDesc: "Retail y e-commerce en un solo sistema.",
      hero: {
        kicker: "SOLUCIÓN — RETAIL Y E-COMMERCE",
        titleA: "Todos los canales.",
        titleEm: "Un solo",
        titleB: "stock.",
        sub: "Tienda, online, mayorista — un inventario, un libro mayor, una ficha de cliente. Vende donde sea sin reintroducir nada.",
        ctas: [
          { label: "Reservar una demo", href: "/contact" },
          { label: "Ver las funciones", href: "/features#crm-sales" },
        ],
      },
      challenges: {
        label: "EL DOLOR",
        title: "Dónde suele romperse el retail",
        lede: "Los canales se multiplican más rápido que las herramientas pensadas para gestionarlos.",
        items: [
          {
            title: "Los canales no comparten stock",
            desc: "Vender online lo que ya se vendió en tienda es el pan de cada día.",
          },
          {
            title: "La conciliación es manual",
            desc: "Los pagos de cuatro canales se cuadran a mano.",
          },
          {
            title: "Los clientes son fragmentos",
            desc: "El mismo comprador existe en tres sistemas con tres historiales.",
          },
          {
            title: "La demanda es una suposición",
            desc: "Se repone cuando el estante ya está vacío.",
          },
        ],
      },
      how: {
        label: "CÓMO AYUDA OPSERON",
        title: "Un inventario, todos los canales",
        lede: "Cada venta descuenta el mismo stock, alimenta el mismo libro mayor y actualiza la misma ficha de cliente — donde haya ocurrido.",
        items: [
          {
            module: "Comercio",
            points: [
              "Pedidos de todos los canales en una sola cola",
              "Automatización de pedido a factura",
              "Devoluciones tramitadas contra el pedido original",
              "Listas de precios por canal y cliente",
            ],
          },
          {
            module: "Inventario",
            points: [
              "Stock en tiempo real entre tiendas y almacenes",
              "Órdenes de traslado entre ubicaciones",
              "Pronósticos de demanda por SKU",
              "Conteos cíclicos que detectan desviaciones pronto",
            ],
          },
          {
            module: "CRM y Marketing",
            points: [
              "Una ficha de cliente por comprador",
              "Scoring de comportamiento y segmentos",
              "Campañas con atribución",
              "Historial apto para programas de fidelidad",
            ],
          },
          {
            module: "Finanzas",
            points: [
              "Informes de ingresos por canal",
              "Conciliación de pagos por canal",
              "Facturas de proveedores casadas con órdenes de compra",
              "Multimoneda para ventas transfronterizas",
            ],
          },
        ],
      },
      outcomes: {
        label: "QUÉ CAMBIA",
        title: "El mes después de la puesta en marcha",
        items: [
          "La sobreventa se acaba — el stock se comparte por diseño",
          "El tiempo de conciliación cae un orden de magnitud",
          "El historial de un comprador es un expediente, no tres",
          "Las reposiciones siguen pronósticos",
          "El cierre mensual incluye todos los canales",
        ],
      },
      stats: [
        { value: "1×", label: "stock contado una vez, válido en todas partes" },
        { value: "<24 h", label: "para un ERP retail funcionando" },
        { value: "5×", label: "más barato que las suites heredadas" },
      ],
      other: {
        label: "SOLUCIONES RELACIONADAS",
        title: "También para ti",
        items: [
          {
            title: "Distribución y mayoristas",
            desc: "El flujo multi-almacén de la trastienda de tu negocio.",
            cta: { label: "Explorar distribución", href: "/solutions/distribution" },
          },
          {
            title: "Servicios profesionales",
            desc: "Proyectos y facturación para minoristas con servicios.",
            cta: { label: "Explorar servicios", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "VENDE DONDE SEA, CUENTA UNA VEZ",
        titleA: "Un stock.",
        titleEm: "Todos los",
        titleB: "canales.",
        sub: "Ve la cadena retail en vivo en 30 minutos.",
        primary: { label: "Reservar una demo", href: "/contact" },
        secondary: { label: "Ver precios", href: "/pricing" },
      },
    },
  },

  security: {
    title: "Seguridad y cumplimiento — listo para RGPD | Opseron",
    description:
      "Cifrado, acceso por roles, aislamiento por fila y registros de auditoría inmutables. Protección de datos por diseño. Residencia de datos en la región que elijas.",
    ogTitle: "La confianza es una función, no un extra.",
    ogDesc: "Cifrado, aislamiento, auditoría inmutable. Integrado.",
    hero: {
      kicker: "SEGURIDAD Y CUMPLIMIENTO",
      titleA: "La confianza se",
      titleEm: "ingenia,",
      titleB: "no se promete.",
      sub: "Acceso por roles, aislamiento por fila, registros de auditoría inmutables y cifrado — en el núcleo de la plataforma, no clavados después.",
      ctas: [
        { label: "Reservar una demo", href: "/contact" },
        { label: "Leer la documentación", href: "/platform" },
      ],
    },
    pillars: {
      label: "LOS PILARES",
      title: "La seguridad como arquitectura",
      lede: "Cada ruta de datos pasa por los mismos controles — no existe puerta trasera que un módulo pueda saltarse.",
      items: [
        {
          title: "Control de acceso",
          desc: "Los permisos son por roles a nivel de módulo y de registro, con aislamiento por fila para cada entidad y sucursal.",
          bullets: ["RBAC en cada ruta", "Aislamiento por fila entidad/sucursal", "Mínimo privilegio por defecto"],
        },
        {
          title: "Auditoría inmutable",
          desc: "Cada acción sensible se registra en un log a prueba de manipulaciones, anclado en cadena.",
          bullets: ["Raíces de auditoría encadenadas (Merkle)", "Sin borrados, sin ediciones en silencio", "Historial completo por registro"],
        },
        {
          title: "Cifrado",
          desc: "Los datos se cifran en tránsito y en reposo; la gestión de claves la asume la plataforma.",
          bullets: ["TLS en tránsito", "Cifrado en reposo", "Gestión segura de secretos"],
        },
        {
          title: "Protección de datos",
          desc: "Tratamientos preparados para RGPD y regímenes equivalentes, con derechos de los interesados por diseño.",
          bullets: ["Flujos listos para RGPD", "Derechos de los interesados", "Gestión de consentimiento y supresión"],
        },
        {
          title: "Residencia de datos",
          desc: "Elige la región donde viven tus datos. Exporta cuando quieras en formatos abiertos.",
          bullets: ["Regiones elegidas por el cliente", "Exportación en formatos abiertos", "Opciones on-premise para Enterprise"],
        },
        {
          title: "Seguridad operativa",
          desc: "Copias, monitorización y actualizaciones de seguridad son parte de la plataforma, no de tus problemas.",
          bullets: ["Copias automatizadas", "Monitorización de disponibilidad", "Parches de seguridad y dependencias"],
        },
      ],
    },
    ops: {
      label: "OPERACIONES",
      title: "Lo que la mantiene en marcha",
      lede: "La misma disciplina de ingeniería que hace rápida a la plataforma es la que la mantiene segura.",
      items: [
        {
          title: "Copia y recuperación",
          desc: "Copias automatizadas con procedimientos de recuperación probados y restauración a un punto en el tiempo.",
        },
        {
          title: "Monitorización y alertas",
          desc: "Seguimiento de salud, latencia y errores en toda la plataforma, con alertas proactivas.",
        },
        {
          title: "Actualizaciones sin interrupción",
          desc: "Despliegue continuo sin tiempos de inactividad y ventanas de mantenimiento programadas.",
        },
        {
          title: "Revisiones de acceso",
          desc: "Las acciones administrativas se registran y revisan; los permisos siguen a los roles, no a los hábitos.",
        },
      ],
    },
    compliance: {
      label: "CUMPLIMIENTO",
      title: "Listo para la regulación, en todo el mundo",
      lede: "Opseron está diseñado para que los programas de cumplimiento se construyan sobre él — no para que el cumplimiento sea tu proyecto.",
      items: [
        {
          title: "RGPD",
          desc: "Registros de tratamiento, flujos de exportación y borrado, y registros que respaldan la rendición de cuentas.",
        },
        {
          title: "Reglas fiscales locales",
          desc: "Tipos impositivos, retenciones legales y reglas de declaración configurables por país — IVA, sales tax, cotizaciones sociales.",
        },
        {
          title: "Derechos de los interesados",
          desc: "Acceso, rectificación y supresión respaldados por la plataforma, incluida la gestión de consentimiento.",
        },
        {
          title: "Garantías contractuales",
          desc: "Los acuerdos Enterprise incluyen cláusulas de tratamiento, compromisos de disponibilidad y anexos de seguridad.",
        },
      ],
    },
    cta: {
      kicker: "AUDÍTANOS",
      titleA: "Ve los",
      titleEm: "controles",
      titleB: "en la demo.",
      sub: "30 minutos, tus escenarios — arquitectura de seguridad incluida.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Hablar con ventas", href: "/contact" },
    },
  },

  about: {
    title: "Acerca de Opseron — la empresa detrás de la plataforma",
    description:
      "Opseron existe porque las empresas deberían funcionar con un sistema, no con un mosaico de herramientas. Conoce nuestra misión, principios e ingeniería.",
    hero: {
      kicker: "ACERCA DE OPSERON",
      titleA: "Las empresas deberían funcionar con",
      titleEm: "un solo",
      titleB: "sistema.",
      sub: "Construimos el sistema operativo de la empresa: CRM, ERP, MRP, RR. HH. y BI sobre un único modelo de datos, a un precio que una empresa de mercado medio puede pagar de verdad.",
    },
    story: {
      label: "LA HISTORIA",
      title: "Construido desde cero, no cosido",
      paragraphs: [
        "Opseron empezó con una observación simple: la mayoría de las empresas no tienen un problema de software, tienen un problema de dispersión. Ocho herramientas, doce accesos, cinco hojas de cálculo — y la persona que las conecta suele ser un empleado que ya tiene un empleo de jornada completa.",
        "Así que construimos lo contrario: un único modelo de datos, envuelto en un bus de eventos, donde cada módulo comparte los mismos clientes, productos, equipos y eventos. Una cotización se vuelve pedido, un pedido factura, una factura asiento — automáticamente, cada vez, sin una persona en el medio.",
        "Somos una empresa dirigida por ingeniería, sin sede en particular y presente en todas partes a la vez. Nuestro equipo trabaja en todo el mundo, la plataforma corre en la infraestructura que elijas y el producto se demuestra, no se promete.",
      ],
    },
    numbers: [
      { value: "24+", label: "módulos sobre un modelo de datos" },
      { value: "30+", label: "servicios detrás de la API" },
      { value: "6", label: "idiomas de interfaz, RTL completo" },
      { value: "<24 h", label: "de despliegue estándar" },
    ],
    values: {
      label: "LOS VALORES",
      title: "Por lo que optimizamos",
      items: [
        {
          title: "Cero reintroducción",
          desc: "Cada función se juzga con una pregunta: ¿esto elimina tecleo, o lo añade?",
        },
        {
          title: "Una sola fuente de verdad",
          desc: "Los datos se escriben una vez y se confía en ellos en todas partes. Sin duelos de datos maestros, sin rompecabezas de conciliación.",
        },
        {
          title: "Tiempo real, siempre",
          desc: "El pensamiento por lotes es para empresas por lotes. La plataforma reacciona a los eventos.",
        },
        {
          title: "Velocidad del cliente",
          desc: "El objetivo del software es que el lunes sea mejor que el viernes. Entregamos en consecuencia.",
        },
      ],
    },
    principles: {
      label: "LOS PRINCIPIOS",
      title: "Cómo construimos",
      items: [
        "Entregar pequeño, entregar seguido — despliegues continuos y no disruptivos.",
        "Abierto por defecto — API, webhooks y exportaciones son ciudadanos de primera clase.",
        "La seguridad es arquitectura, no una lista de verificación.",
        "Mantener a un humano en el bucle — la automatización propone, las personas deciden.",
        "La plataforma debe ser aburrida de operar: copias, monitorización y actualizaciones gestionadas.",
      ],
    },
    cta: {
      kicker: "VEN A VERLO",
      titleA: "Conoce el",
      titleEm: "sistema,",
      titleB: "no las diapositivas.",
      sub: "Una plataforma funcional, tus escenarios, treinta minutos.",
      primary: { label: "Reservar una demo", href: "/contact" },
      secondary: { label: "Leer el blog", href: "/blog" },
    },
  },

  contact: {
    title: "Contactar con Opseron — demo o ventas",
    description:
      "Reserva una demo de 30 minutos con tus escenarios o habla con nuestro equipo sobre precios, migración e implementación. Respuesta en 24 horas.",
    hero: {
      kicker: "CONTACTO",
      titleA: "Habla con",
      titleEm: "personas",
      titleB: "que entregan.",
      sub: "Reserva una demo, pregunta por la migración o haz una pregunta difícil. Una persona real responde en 24 horas.",
    },
    form: {
      name: "Nombre completo",
      email: "Email de trabajo",
      company: "Empresa",
      size: "Tamaño de la empresa",
      sizes: ["1–19 personas", "20–99 personas", "100–499 personas", "500–999 personas", "1.000+ personas"],
      country: "País / región",
      message: "¿Qué quieres hacer funcionar con un solo sistema?",
      messagePlaceholder: "p. ej. ventas, fabricación y finanzas para una empresa de 120 personas...",
      submit: "Enviar mensaje",
      submitMailto: "Enviar",
      error: "Completa tu nombre, email y mensaje.",
      success: "Gracias — tu mensaje está listo en tu app de correo. Respondemos en 24 horas.",
      required: "Obligatorio",
    },
    info: {
      label: "LÍNEAS DIRECTAS",
      title: "O escríbenos directamente",
      lede: "Para todo lo demás, hay personas.",
      items: [
        { title: "Ventas", desc: "sales@opseron.com", href: "mailto:sales@opseron.com" },
        { title: "General", desc: "hello@opseron.com", href: "mailto:hello@opseron.com" },
        { title: "Plataforma", desc: "Explorar la plataforma", href: "/platform" },
        { title: "Docs", desc: "Documentación de desarrollo y admin", href: "https://github.com/init-abdellm/opseron" },
      ],
    },
    response: {
      label: "TIEMPOS DE RESPUESTA",
      title: "Qué pasa después",
      items: [
        { title: "24 horas", desc: "Una persona responde tu mensaje — no un bot, no una secuencia." },
        { title: "Demo en la misma semana", desc: "Agendamos tu demo de 30 minutos con un ingeniero que conoce el producto." },
        { title: "Despliegue en 24 horas", desc: "Si decides avanzar, tu sandbox se convierte en tu sistema de producción." },
      ],
    },
  },

  blogIndex: {
    title: "Blog — dirigir una empresa con un solo sistema | Opseron",
    description:
      "Textos prácticos sobre ERP, CRM, MRP, RR. HH., protección de datos y operaciones sin dispersión de herramientas. Del equipo Opseron.",
    hero: {
      kicker: "EL BLOG",
      titleA: "Notas sobre dirigir",
      titleEm: "una empresa",
      titleB: "bien.",
      sub: "Textos prácticos sobre operaciones, software y la matemática de la dispersión. Sin notas de prensa.",
    },
    readTime: "min de lectura",
    noPosts: "Aún no hay artículos en este idioma. La edición en inglés tiene más.",
    backToBlog: "Volver al blog",
    categories: ["Operaciones", "ERP", "MRP", "Cumplimiento"],
  },

  notFound: {
    kicker: "ERROR 404 — COORDENADAS PERDIDAS",
    titleA: "Esta página",
    titleEm: "no",
    titleB: "existe.",
    sub: "El sistema no encontró nada en esta dirección. Todo lo demás funciona con normalidad.",
    home: { label: "Volver al inicio", href: "/" },
    explore: { label: "Explorar la plataforma", href: "/platform" },
  },

  legal: {
    privacy: {
      title: "Política de privacidad | Opseron",
      description: "Cómo Opseron Technologies recopila, utiliza y protege los datos personales — conforme a la Loi 09-08 de la CNDP y al RGPD.",
      heading: "Política de privacidad",
      updated: "Última actualización: 4 de agosto de 2026",
      intro: "Esta política explica cómo Opseron Technologies (Opseron, nosotros) recopila, utiliza y protege los datos personales cuando usted visita nuestro sitio web o utiliza la plataforma Opseron.",
      sections: [
        {
          heading: "Quiénes somos",
          body: "Opseron Technologies es la empresa que opera este sitio web y la plataforma Opseron. Para preguntas sobre privacidad, escriba a hello@opseron.com — responde una persona.",
        },
        {
          heading: "Qué recopilamos",
          body: "Recopilamos la información que nos proporciona y la que se genera con su uso del servicio.",
          list: [
            "Datos de cuenta: nombre, correo de trabajo, empresa y credenciales.",
            "Datos de uso: páginas visitadas, funciones utilizadas, actividad y señales de rendimiento.",
            "Datos transaccionales: registros de pedidos, facturas y solicitudes de soporte.",
            "Comunicaciones: mensajes enviados a través de formularios o correo electrónico.",
            "Datos de usuarios finales: si usted es cliente de uno de nuestros clientes, tratamos estos datos en su nombre según un contrato de tratamiento de datos.",
          ],
        },
        {
          heading: "Cómo los utilizamos",
          body: "Utilizamos los datos personales para prestar el servicio, protegerlo, ofrecer soporte, mejorar el producto y — con su consentimiento — enviar novedades.",
          list: [
            "Operar, mantener y proteger la plataforma.",
            "Prestar soporte y responder a las solicitudes.",
            "Enviar notificaciones del servicio y, con consentimiento, marketing.",
            "Analizar el uso para mejorar el rendimiento y las funciones.",
            "Cumplir las obligaciones legales.",
          ],
        },
        {
          heading: "Bases legales",
          body: "Tratamos los datos personales con arreglo a las siguientes bases: ejecución de un contrato, interés legítimo, consentimiento y obligación legal. Puede retirar su consentimiento en cualquier momento.",
        },
        {
          heading: "Compartición y encargados",
          body: "Nunca vendemos datos personales. Compartimos datos con encargados que nos ayudan a operar el servicio (alojamiento, entrega de correo, herramientas de soporte), mediante contratos que los vinculan a sus instrucciones. La lista completa de subencargados está disponible a petición.",
        },
        {
          heading: "Conservación y seguridad",
          body: "Los datos se conservan solo el tiempo necesario para los fines anteriores o el exigido por la ley. Los datos en tránsito y en reposo están cifrados; el acceso se controla por roles y se audita. En caso de una brecha que afecte a sus datos, le notificamos a usted y a las autoridades competentes según lo exija la ley.",
          list: [
            "Cifrado en tránsito (TLS) y en reposo.",
            "Control de acceso por roles y registros de auditoría.",
            "Copias de seguridad automáticas con recuperación probada.",
            "Eliminación a petición, sin conservación silenciosa.",
          ],
        },
        {
          heading: "Sus derechos",
          body: "Según su ubicación, usted puede tener derecho a acceder, corregir, eliminar o exportar sus datos, a oponerse o limitar el tratamiento y a la portabilidad. Honramos estos derechos en virtud de la Loi 09-08 de la CNDP (Marruecos) y del RGPD (Europa), también para los usuarios finales de nuestros clientes, a través del cliente.",
          list: [
            "Derecho de acceso",
            "Derecho de rectificación",
            "Derecho al borrado",
            "Derecho a la portabilidad",
            "Derecho de oposición y limitación",
          ],
        },
        {
          heading: "Cookies y tecnologías similares",
          body: "Utilizamos cookies esenciales para operar el servicio y cookies analíticas opcionales para comprender el uso agregado. Puede controlar las cookies en su navegador; la plataforma funciona sin cookies opcionales.",
        },
        {
          heading: "Transferencias internacionales",
          body: "Ofrecemos residencia de datos en la región que elija. Cuando los datos cruzan fronteras, nos basamos en cláusulas contractuales tipo y garantías equivalentes.",
        },
        {
          heading: "Cambios en esta política",
          body: "Podemos actualizar esta política a medida que evoluciona el servicio. Los cambios importantes se anuncian en esta página y, cuando es necesario, por correo electrónico. La fecha de vigencia anterior muestra siempre la versión vigente.",
        },
      ],
      contact: "¿Preguntas sobre esta política o sus datos? Escríbanos — respondemos en un plazo de 72 horas.",
    },
    terms: {
      title: "Términos del servicio | Opseron",
      description: "Los términos que rigen el uso de opseron.com y de la plataforma Opseron por parte de clientes y visitantes.",
      heading: "Términos del servicio",
      updated: "Última actualización: 4 de agosto de 2026",
      intro: "Estos términos rigen su uso de la plataforma Opseron y de este sitio web. Al crear una cuenta o utilizar el servicio, usted los acepta. Para los clientes, el formulario de pedido y estos términos constituyen el acuerdo.",
      sections: [
        {
          heading: "El servicio",
          body: "Opseron ofrece una plataforma integrada de gestión empresarial (ERP, CRM, MRP, RR. HH. y más) accesible por internet. La mejoramos continuamente: las funciones pueden añadirse, modificarse o retirarse con un aviso razonable.",
        },
        {
          heading: "Cuentas y acceso",
          body: "Usted es responsable de las cuentas de su espacio de trabajo, incluidas las acciones de sus usuarios y la confidencialidad de las credenciales. Podemos suspender un acceso que se utilice en violación de estos términos.",
          list: [
            "Una cuenta por persona, con permisos por roles.",
            "Mantenga las credenciales confidenciales; informe de cualquier uso indebido.",
            "Proporcione información exacta de empresa y facturación.",
          ],
        },
        {
          heading: "Cargos y pago",
          body: "Los planes se facturan por usuario y mes (o según el acuerdo). Las facturas vencen según los términos indicados. El pago tardío puede conllevar la suspensión tras aviso. Los cambios de precio para el siguiente período de renovación se anuncian con al menos 30 días de antelación.",
        },
        {
          heading: "Uso aceptable",
          body: "No debe utilizar el servicio para infringir la ley, enviar mensajes comerciales no solicitados, almacenar contenido ilícito o intentar acceder sin autorización a la plataforma, a nuestros sistemas o a los datos de otros clientes.",
          list: [
            "Sin contenido ilícito o que infrinja derechos.",
            "Sin spam ni abuso de las funciones de mensajería.",
            "Sin sondeos, scraping ni automatización no autorizada.",
            "Sin ingeniería inversa más allá de lo permitido por la ley.",
          ],
        },
        {
          heading: "Datos del cliente",
          body: "Los datos que introduce en la plataforma son suyos. Los tratamos para prestar el servicio, no los vendemos y los eliminamos al finalizar. Como encargado de los datos de los usuarios finales de nuestros clientes, seguimos sus instrucciones según el contrato de tratamiento.",
        },
        {
          heading: "Disponibilidad y soporte",
          body: "Buscamos una disponibilidad mensual del 99,9 % de la plataforma, excluidas las mantenciones programadas. Los planes estándar incluyen soporte con tiempos de respuesta indicados; los acuerdos Enterprise añaden SLA dedicados y contactos de soporte.",
        },
        {
          heading: "Propiedad intelectual",
          body: "La plataforma, su diseño y su documentación pertenecen a Opseron Technologies. Usted conserva todos los derechos sobre sus datos. Le concedemos un derecho no exclusivo y no transferible a utilizar el servicio para su negocio durante su suscripción.",
        },
        {
          heading: "Confidencialidad",
          body: "Cada parte mantiene confidencial la información no pública de la otra. Esto cubre sus datos, nuestros precios y arquitectura, y cualquier elemento marcado o razonablemente entendido como confidencial.",
        },
        {
          heading: "Limitación de responsabilidad",
          body: "El servicio se presta con diligencia razonable. En la medida permitida por la ley, nuestra responsabilidad total se limita a las tarifas que usted pagó en los doce meses anteriores a la reclamación. No respondemos de los daños indirectos o consecuentes, incluidos la pérdida de beneficios o de datos.",
        },
        {
          heading: "Duración y rescisión",
          body: "Su suscripción se renueva por el período acordado. Puede cancelar en la renovación; el espacio de trabajo sigue disponible hasta el final del período pagado y sus datos pueden exportarse hasta el cierre de la cuenta. Podemos rescindir con aviso si usted viola estos términos y no subsana la violación en 30 días.",
        },
        {
          heading: "Cambios y derecho aplicable",
          body: "Podemos actualizar estos términos con un aviso razonable; el uso continuado tras el aviso implica aceptación. Estos términos se rigen por las leyes del Reino de Marruecos y las partes se someten a la jurisdicción de sus tribunales.",
        },
      ],
      contact: "¿Preguntas sobre estos términos? Escríbanos — respondemos a cada mensaje.",
    },
  },
};

export default content;