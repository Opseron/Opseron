import type { PageContent } from "../types";

const content: PageContent = {
  home: {
    title: "Opseron — ERP, CRM, MRP & HRM auf einer Plattform",
    description:
      "Opseron vereint ERP, CRM, MRP, HRM, SCM und BI auf einer Plattform. Angebote werden zu Aufträgen, Aufträge zu Rechnungen — automatisch. In unter 24 Stunden live, zum Mittelstands-Preis.",
    ogTitle: "Alle Abläufe. Ein System.",
    ogDesc:
      "CRM, ERP, MRP, HRM und BI auf einem Datenmodell. Keine Doppelerfassung. Live in unter 24 Stunden.",
    hero: {
      kicker: "DAS BETRIEBSSYSTEM FÜR UNTERNEHMEN",
      titleA: "Alle Abläufe.",
      titleEm: "Ein",
      titleB: "System.",
      sub: "Opseron vereint CRM, ERP, MRP, HRM, SCM und BI auf einer Plattform — ein Angebot wird zum Auftrag, ein Auftrag zur Rechnung, und nichts wird je zweimal erfasst.",
      ctas: [
        { label: "Demo buchen", href: "/contact" },
        { label: "Plattform entdecken", href: "/platform" },
      ],
      note: "Ohne Kreditkarte. Deployment in unter 24 Stunden.",
      trust: [
        "Live in < 24 h",
        "5× günstiger als Legacy-Suiten",
        "6 Sprachen · volles RTL",
        "KI-nativer Kern",
      ],
    },
    console: {
      caption: "ABB. 01 — LIVE-OPERATIONS-KONSOLE",
      label: "OPERATIONS-KONSOLE",
      statusLabel: "ALLE SYSTEME",
      statusValue: "NOMINAL",
      healthLabel: "SUITE-GESUNDHEIT",
      healthValue: "98,4 %",
      colLead: "LEAD",
      colPipeline: "PIPELINE",
      colDelivered: "GELIEFERT",
      kpiOrders: "AUFTRÄGE HEUTE",
      kpiRevenue: "UMSATZ (YTD)",
      kpiWip: "ARBEITSAUFTRÄGE",
      kpiSlots: "KAPAZITÄT",
      feedTitle: "EVENT-STREAM — ALLE MODULE, EINE LEITUNG",
      feed: [
        { time: "09:41", text: "Angebot Q-2041 angenommen · Auftrag erstellt · Bestand reserviert" },
        { time: "09:52", text: "AA-1042 abgeschlossen · Fertigware auf WH-01 gutgeschrieben" },
        { time: "10:07", text: "Auftrag OR-883 versendet · Rechnung erstellt · Steuer angewandt" },
        { time: "10:19", text: "Rechnung INV-521 bezahlt · Journalbuchung gebucht · abgeglichen" },
        { time: "10:33", text: "Bestandsalarm: SKU TEX-2201 unter Meldebestand · Bestellung entworfen" },
      ],
    },
    ticker: [
      "CRM", "ERP", "MRP", "HRM", "SCM", "BI", "CPQ", "FINANZEN",
      "SERVICE-DESK", "BESCHAFFUNG", "FERTIGUNG", "PROJEKTE",
    ],
    problem: {
      label: "01 — DIE KOSTEN DER FRAGMENTIERUNG",
      titleA: "Acht bis zwölf Tools.",
      titleEm: "Keins",
      titleB: "verbindet sie.",
      lede: "Die meisten Unternehmen laufen auf einem Flickwerk: Buchhaltungssoftware, ein CRM, ein HR-Tool, Excel-Tabellen, die alles zusammenhalten. Daten werden von Hand kopiert, Entscheidungen stützen sich auf veraltete Zahlen, und jedes Abo addiert sich leise.",
      items: [
        {
          title: "Daten leben in Silos",
          desc: "Das CRM hält eine Version des Kunden, das Hauptbuch eine andere, der Bestand eine dritte. Niemand sieht das ganze Bild.",
        },
        {
          title: "Alles wird doppelt erfasst",
          desc: "Dasselbe Angebot wird zum Auftrag, dann zur Rechnung, dann zur Buchung — jedes Mal von einem Menschen neu eingegeben.",
        },
        {
          title: "Entscheidungen auf veralteten Zahlen",
          desc: "Berichte werden Monatsende in Excel zusammengebaut. Wenn sie fertig sind, beschreiben sie den letzten Monat.",
        },
        {
          title: "Abos stapeln sich",
          desc: "Acht bis zwölf Tools kosten mehr als eine komplette Suite — bevor man die halb funktionierenden Integrationen bezahlt.",
        },
      ],
      stats: [
        { value: "8–12", label: "Tools ersetzt durch eine Plattform" },
        { value: "40 %", label: "der Arbeitszeit verloren durch Doppelerfassung" },
        { value: "5×", label: "günstiger als Legacy-Enterprise-Suiten" },
        { value: "<24 h", label: "vom Kauf bis zur ersten Rechnung" },
      ],
    },
    chain: {
      label: "02 — DURCH DESIGN VERBUNDEN",
      titleA: "Angebot annehmen.",
      titleEm: "Alles andere",
      titleB: "folgt.",
      lede: "Opseron ist ein Datenmodell, umhüllt von einem Event-Bus. Wenn in einem Modul etwas passiert, weiß jedes andere es bereits — keine Sync-Jobs, kein Middleware, keine Doppelerfassung.",
      steps: [
        {
          title: "Angebot angenommen",
          desc: "Ein Auftrag wird erstellt, Bestand reserviert, die Pipeline aktualisiert sich von selbst.",
          auto: "AUTOMATISCH",
        },
        {
          title: "Auftrag geliefert",
          desc: "Eine Rechnung wird mit den richtigen Steuerregeln erzeugt, der Bestand sinkt im selben Moment.",
          auto: "AUTOMATISCH",
        },
        {
          title: "Rechnung bezahlt",
          desc: "Die Buchung wird erstellt, der Bankabgleich öffnet sich, die Kundengesundheit aktualisiert sich.",
          auto: "AUTOMATISCH",
        },
        {
          title: "Vertrag verlängert",
          desc: "Wiederkehrende Rechnungen laufen weiter, das Support-SLA startet neu, das Account-Team wird informiert.",
          auto: "AUTOMATISCH",
        },
      ],
      footer: "Keine Integrationen zu konfigurieren. Keine Skripte zu pflegen. Die Kette ist die Plattform.",
    },
    modules: {
      label: "03 — 24 MODULE, EIN DATENMODELL",
      titleA: "Eine Plattform, gebaut wie ein",
      titleEm: "komplettes",
      titleB: "System.",
      lede: "Jedes Modul teilt dieselben Kunden, Produkte, Teams und Ereignisse. Das ist der Unterschied zwischen einer Tool-Sammlung und einem Betriebssystem für Ihr Unternehmen.",
      cta: { label: "Alle Funktionen ansehen", href: "/features" },
    },
    dark: {
      label: "04 — STANDARDMÄSSIG ECHTZEIT",
      titleA: "Reaktionen passieren in",
      titleEm: "Millisekunden,",
      titleB: "nicht über Nacht.",
      lede: "Ein modernes Unternehmen wartet nicht auf den Nacht-Batch. Opseron ist im Kern ereignisgesteuert — jede Änderung ist sofort für alle sichtbar, die sie brauchen.",
      cards: [
        {
          num: "01",
          title: "KI-Co-Pilot",
          desc: "Ein Assistent, der in Ihren Daten lebt. Er meldet den Kunden, der abspringen will, den Bestand, der in drei Wochen leer ist, die Chance, die nicht klappt.",
          bullets: ["Predictive Alerts über alle Module", "Entwirft E-Mails, Angebote, Zusammenfassungen", "Anbindung an 5 KI-Anbieter"],
        },
        {
          num: "02",
          title: "Workflow-Automatisierung",
          desc: "No-Code-Regeln, die Ihre Nachfassarbeiten erledigen: überfällige Rechnungen werden gemahnt, niedriger Bestand bestellt, SLA-Verstöße eskaliert — vom System, nicht von einem Menschen.",
          bullets: ["Visueller Builder, null Code", "Trigger auf jedes Ereignis", "Vollständiger Ausführungshistorie"],
        },
        {
          num: "03",
          title: "Ereignisgesteuerter Kern",
          desc: "Kafka und WebSockets unter der Haube. Zwei Personen, die denselben Datensatz bearbeiten, werden live erkannt; jede Änderung ist ohne Neuladen sichtbar.",
          bullets: ["Echtzeit-Benachrichtigungen", "Konflikterkennung und -auflösung", "Event-Audit für jede Aktion"],
        },
      ],
    },
    why: {
      label: "05 — DIE RECHNUNG",
      titleA: "Enterprise-Grade.",
      titleEm: "Mittelstands-",
      titleB: "Preis.",
      lede: "Legacy-Suiten verkaufen ihren Stapel pro Modul. Opseron verkauft die Plattform. Hier der Vergleich, pro Benutzer und Monat.",
      table: {
        head: ["PLATTFORM", "PREIS / BENUTZER / MONAT", "KOMPLETTE SUITE", "GO-LIVE"],
        rows: [
          { name: "Opseron", price: "Undefined", suite: "Ja", deploy: "< 24 h", highlight: true },
          { name: "Odoo Standard", price: "31 $", suite: "Teilweise", deploy: "1–4 Wochen" },
          { name: "HubSpot Sales Pro", price: "100 $", suite: "Nur CRM", deploy: "Tage" },
          { name: "Microsoft Dynamics", price: "110 $", suite: "Ja", deploy: "2–6 Monate" },
          { name: "SAP S/4HANA Cloud", price: "150–180 $", suite: "Ja", deploy: "6–18 Monate" },
          { name: "Salesforce Enterprise", price: "165 $", suite: "Nur CRM", deploy: "2–6 Monate" },
        ],
      },
      note: "Veröffentlichte Listenpreise, pro Benutzer und Monat, für vergleichbare Mittelstands-Editionen. Ergebnisse können abweichen — meist zu unseren Gunsten.",
    },
    blog: {
      label: "06 — AUS DEM JOURNAL",
      title: "Notizen zum Führen eines Unternehmens.",
      viewAll: "Alle Artikel",
    },
    cta: {
      kicker: "BEREIT, WENN SIE ES SIND",
      titleA: "Führen Sie das ganze Unternehmen auf",
      titleEm: "einem",
      titleB: "System.",
      sub: "Sehen Sie es mit Ihren eigenen Daten in 30 Minuten. Live-Deployment in unter 24 Stunden.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Mit Vertrieb sprechen", href: "/contact" },
    },
  },

  platform: {
    title: "Plattform — einheitliche Daten, Echtzeit-Kern | Opseron",
    description:
      "Opseron ist ein Datenmodell, umhüllt von einem Event-Bus: eine Plattform, auf der CRM, ERP, MRP, HRM und BI Kunden, Produkte und Ereignisse in Echtzeit teilen.",
    ogTitle: "Ein Datenmodell. Ereignisgesteuerter Kern.",
    ogDesc:
      "Jedes Modul teilt dieselben Kunden, Produkte, Teams und Ereignisse — in Echtzeit.",
    hero: {
      kicker: "DIE PLATTFORM",
      titleA: "Keine Tool-Sammlung.",
      titleEm: "Ein Betriebssystem",
      titleB: "für Ihr Unternehmen.",
      sub: "Opseron ist ein Datenmodell, umhüllt von einem Event-Bus. Wenn in einem Modul etwas passiert, weiß jedes andere es bereits.",
      ctas: [
        { label: "Demo buchen", href: "/contact" },
        { label: "Funktionen ansehen", href: "/features" },
      ],
    },
    pillars: {
      label: "VIER PRINZIPIEN",
      title: "Gebaut, wie Abläufe wirklich funktionieren",
      lede: "Jede Architekturentscheidung führt auf eine Frage zurück: Beseitigt das Doppelerfassung — oder fügt es welche hinzu?",
      items: [
        {
          title: "Ein Datenmodell",
          desc: "Kunden, Produkte, Teams und Dokumente werden einmal definiert und überall geteilt. Keine doppelten Stammdaten, kein Abgleich.",
        },
        {
          title: "Ereignisgesteuerter Kern",
          desc: "Ein typisierter Event-Bus verbindet alle Module. Aktionen kaskadieren automatisch — Angebot zu Auftrag zu Rechnung zu Buchung.",
        },
        {
          title: "Standardmäßig Echtzeit",
          desc: "Jede Änderung strömt zu den Menschen, die sie brauchen. Konflikterkennung ist live. Berichte beschreiben die Gegenwart, nicht den letzten Monat.",
        },
        {
          title: "Überall offen",
          desc: "Eine vollständige REST-API, Webhooks und ein Plugin-System. Ihre Daten gehören Ihnen — exportieren Sie alles, integrieren Sie alles.",
        },
      ],
    },
    arch: {
      label: "WIE ES ZUSAMMENPASST",
      titleA: "Vier Ebenen,",
      titleEm: "eine",
      titleB: "Quelle der Wahrheit.",
      lede: "Vom Browser bis zur Datenbank ist jede Ebene so gebaut, dass Daten einmal geschrieben und überall vertraut werden.",
      layers: [
        {
          title: "Anwendungen",
          desc: "Vierundzwanzig Module — CRM, Finanzen, MRP, HR, Projekte, Support und mehr — auf einer gemeinsamen Oberfläche und einem Berechtigungsmodell.",
        },
        {
          title: "Dienste",
          desc: "Modulare Services hinter einer einzigen öffentlichen API. Jede Domäne besitzt ihre Daten; jeder Aufruf ist berechtigt und auditiert.",
        },
        {
          title: "Daten & Ereignisse",
          desc: "Ein relationales Schema mit einem Event-Bus zwischen den Domänen. Kafka-Streams speisen Benachrichtigungen, Analytics und Automatisierung.",
        },
        {
          title: "Infrastruktur",
          desc: "Auf Ihrer oder unserer Cloud, in der Region Ihrer Wahl. Backups, Monitoring und Sicherheitsupdates übernimmt die Plattform.",
        },
      ],
    },
    realtime: {
      label: "DER EVENT-BUS",
      title: "Alles ist mit allem verbunden",
      lede: "Ein Angebot wird angenommen, ein Auftrag entsteht. Wird er versendet, folgt eine Rechnung. Wird sie bezahlt, eine Buchung. Keine Skripte, keine Batch-Jobs, keine manuellen Übergaben.",
      bullets: [
        "Angebot angenommen → Auftrag + Bestandsreservierung",
        "Auftrag geliefert → Rechnung + Bestandsabbuchung",
        "Rechnung bezahlt → Buchung + Abgleich",
        "Mitarbeiter eingestellt → HR-Akte + Lohnfähigkeit",
        "SLA verletzt → Eskalation + Benachrichtigung",
      ],
    },
    modules: {
      label: "DIE MODULE",
      title: "Vierundzwanzig Module. Ein System.",
      lede: "Jedes ist für sich tief. Zusammen sind sie der Unterschied zwischen Software und einem Betriebssystem.",
      cta: { label: "Alle Funktionen ansehen", href: "/features" },
    },
    global: {
      label: "FÜR ÜBERALL GEMACHT",
      title: "Ihr Unternehmen, in Ihrer Sprache",
      lede: "Opseron kommt mit sechs Oberflächensprachen, vollem Rechts-nach-links-Support, Multi-Währung und Multi-Entity — eine Plattform für einen Konzern auf drei Kontinenten.",
      items: [
        {
          title: "Sechs Sprachen, volles RTL",
          desc: "English, Français, Deutsch, Español, 中文 und العربية — inklusive komplettem Rechts-nach-links-Layout für Arabisch.",
        },
        {
          title: "Multi-Entity & Multi-Branch",
          desc: "Mehrere Einheiten auf einer Instanz mit vollständig isolierten Daten, konsolidiertem Reporting und Berechtigungen je Standort.",
        },
        {
          title: "Multi-Währung",
          desc: "Transaktionen in jeder Währung mit konfigurierbaren Kursen, Standardwerten je Einheit und Echtzeit-Konsolidierung.",
        },
        {
          title: "Datenresidenz nach Wahl",
          desc: "Hosting in der Region, die Ihre Compliance verlangt. Ihre Daten gehören Ihnen — exportieren Sie jederzeit in offenen Formaten.",
        },
      ],
    },
    cta: {
      kicker: "SEHEN SIE ES BEWEGEN",
      titleA: "Beobachten Sie die Kette",
      titleEm: "reagieren",
      titleB: "— live.",
      sub: "Eine 30-Minuten-Demo, mit Ihren Szenarien, in Ihrem Tempo.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Preise vergleichen", href: "/pricing" },
    },
  },

  features: {
    title: "Funktionen — alle Module der Opseron-Plattform",
    description:
      "CRM, Angebote und CPQ, Finanzen, HR und Lohn, Beschaffung und Lager, Fertigung (MRP), Projekte, Support, KI und Automatisierung — alles auf einer Plattform.",
    ogTitle: "Vierundzwanzig Module, eine Plattform.",
    ogDesc: "Vom ersten Lead bis zum Hauptbuch — alle Abläufe in einem System.",
    hero: {
      kicker: "DIE FUNKTIONEN",
      titleA: "Tief in jeder Domäne.",
      titleEm: "Vereint",
      titleB: "in einem System.",
      sub: "Jedes Modul ist für sich ernstzunehmen. Zusammen teilen sie ein Datenmodell — das ist es, was das Unternehmen als Ganzes laufen lässt.",
      ctas: [
        { label: "Demo buchen", href: "/contact" },
        { label: "Plattform ansehen", href: "/platform" },
      ],
    },
    groups: [
      {
        id: "crm-sales",
        num: "01",
        title: "CRM & Vertrieb",
        desc: "Vom ersten Kontakt bis zum Vertrag — mit dem Kontext, der Deals gewinnt.",
        items: [
          "Lead-Erfassung aus jeder Quelle: Web, Telefon, E-Mail, Event, Social",
          "Pipeline mit Stufen, Zuständigen und wahrscheinlichkeitsgewichteten Prognosen",
          "Verhaltens-Scoring, das sagt, wen Sie heute anrufen sollten",
          "Territorien und Teams mit rollenbasiertem Zugriff",
          "Kundengesundheits-Scores mit Abwanderungssignalen",
          "KI-Empfehlungen für die nächste beste Aktion je Deal",
        ],
      },
      {
        id: "cpq-quotations",
        num: "02",
        title: "Angebote & CPQ",
        desc: "Professionelle Angebote in Minuten — freigegeben und signiert, ohne die Plattform zu verlassen.",
        items: [
          "Angebots-Builder mit Preis-, Rabatt- und Margenregeln",
          "Freigabeworkflows mit konfigurierbaren Schwellen",
          "Elektronische Signatur und Leseverfolgung (wer, wann, woher)",
          "CPQ-Regeln: Inklusionen, Exklusionen, Empfehlungen",
          "Win/Loss-Analytik mit Zykluszeit und Conversion",
          "Versionierte Historie jeder Revision",
        ],
      },
      {
        id: "finance",
        num: "03",
        title: "Finanzen & Buchhaltung",
        desc: "Ein vollständiges Hauptbuch, automatisch synchron mit dem Rest des Unternehmens.",
        items: [
          "Vollständiger Kontenplan mit Buchungen",
          "Kundenrechnungen mit Zahlungsverfolgung",
          "Lieferantenrechnungen und Zahlungen",
          "Automatischer Bankabgleich",
          "Anlagevermögen mit automatischer Abschreibung",
          "Jahresbudgets mit Echtzeit-Abweichung",
          "Spesenabrechnungen mit Genehmigungsrouting",
          "Multi-Währung mit konfigurierbaren Kursen",
          "Wiederkehrende Buchungen und Kosten-/Profitcenter",
        ],
      },
      {
        id: "hr-payroll",
        num: "04",
        title: "HR & Lohn",
        desc: "Vom Vertrag bis zur Gehaltsabrechnung — eine Mitarbeiterakte, keine Duplikate.",
        items: [
          "Vollständige Mitarbeiterakten: Vertrag, Position, Vorgesetzter, Historie",
          "Urlaubsanträge mit Salden und Erwerbsregeln",
          "Zeit- und Anwesenheitserfassung",
          "Lohnabrechnung mit gesetzlichen Beiträgen und Abzügen",
          "Gehaltsabrechnungen und Self-Service-Portal",
          "Recruiting: Stellen, Bewerber, Interview-Pipeline",
          "Leistungsbeurteilungen und individuelle Ziele",
        ],
      },
      {
        id: "procurement-inventory",
        num: "05",
        title: "Beschaffung & Lager",
        desc: "Gut einkaufen, clever lagern, alles nachverfolgen.",
        items: [
          "Bestellanforderungen mit Genehmigungsrouting",
          "Ausschreibungen an mehrere Lieferanten mit Vergleich",
          "Bestellungen mit Teillieferungsverfolgung",
          "Multi-Warehouse-Lager mit präzisen Orten",
          "Rückverfolgbarkeit über Los- und Seriennummern",
          "Echte Lagerkosten nach FIFO",
          "Bedarfprognosen, die Engpässe vorher melden",
          "Lieferantenbewertung: Qualität, Termine, Preis",
        ],
      },
      {
        id: "mrp-manufacturing",
        num: "06",
        title: "Fertigung (MRP)",
        desc: "Planen, produzieren, Qualität kontrollieren — von der Stückliste bis zum Endprodukt.",
        items: [
          "Stücklisten mit Ausschuss, Ausbeute und Substituten",
          "Arbeitsaufträge mit vollem Lebenszyklus und Statushistorie",
          "Kapazitätsplanung über Arbeitsplätze und Kalender",
          "Materialbedarf aus Kundenaufträgen",
          "Qualitätskontrolle mit Prüfplänen, NCR und CAPA",
          "Produktionskosten: Material, Arbeit, Gemeinkosten",
          "Bestandsabbuchung und Wareneingang bei Abschluss",
        ],
      },
      {
        id: "projects-services",
        num: "07",
        title: "Projekte & Services",
        desc: "Pünktlich und im Budget liefern — und die echte Marge kennen.",
        items: [
          "Projekte mit Meilensteinen, Aufgaben und Abhängigkeiten",
          "Zeiterfassung je Teammitglied und Aufgabe",
          "Budgets mit Ist- vs. Plan-Kosten",
          "Rentabilität je Projekt, Kunde oder Service-Linie",
          "Automatische Umwandlung gewonnener Chancen in Projekte",
          "Ressourcenplanung über das Portfolio",
        ],
      },
      {
        id: "support-knowledge",
        num: "08",
        title: "Support & Wissen",
        desc: "Schnell lösen, automatisch eskalieren, Kunden selbst helfen lassen.",
        items: [
          "Tickets mit Prioritäten und SLA-Überwachung",
          "Automatische Eskalation mit Frist-Erkennung",
          "Kundenportal: einreichen und verfolgen ohne Konto",
          "Interne und externe Wissensdatenbank mit intelligenter Suche",
          "Artikelvorschläge für schnellere Lösungen",
          "SLA-Analytik und Erstantwort-Metriken",
        ],
      },
      {
        id: "marketing",
        num: "09",
        title: "Marketing",
        desc: "Kampagnen, die die Pipeline speisen — gemessen, nicht geraten.",
        items: [
          "E-Mail-Kampagnen mit Öffnungs-, Klick- und Abmelde-Tracking",
          "A/B-Tests, die die bessere Botschaft für Sie finden",
          "Automatisches Lead-Scoring aus Verhalten und Profil",
          "Automationssequenzen: die richtige E-Mail am richtigen Tag",
          "Sperrlisten für Compliance",
          "Multi-Touch-Attributions-Reporting",
        ],
      },
      {
        id: "ai-automation",
        num: "10",
        title: "KI & Automatisierung",
        desc: "Die Plattform übernimmt das Nachfassen — Ihr Team behält das Urteil.",
        items: [
          "KI-Co-Pilot in allen Modulen, 5 Anbieter zur Wahl",
          "Proaktive Alerts: Abwanderungsrisiko, Engpässe, unwahrscheinliche Wins",
          "No-Code-Workflow-Builder mit Triggern auf jedes Ereignis",
          "Vollständige Ausführungshistorie jeder Automation",
          "Entwürfe für E-Mails, Angebote und Zusammenfassungen",
          "Anomalie-Erkennung mit Erklärungen in Klartext",
        ],
      },
      {
        id: "compliance-security",
        num: "11",
        title: "Compliance & Sicherheit",
        desc: "Datenschutz durch Design, Audit als Standard.",
        items: [
          "Rollenbasierter Zugriff auf jedes Modul und jeden Datensatz",
          "Zeilen-Isolation je Einheit und Standort",
          "Unveränderliche, manipulationssichere Audit-Logs",
          "Datenschutz bereit für DSGVO und vergleichbare Regime",
          "Verschlüsselung in Transit und at Rest",
          "Export Ihrer Daten jederzeit, in offenen Formaten",
        ],
      },
      {
        id: "analytics-reports",
        num: "12",
        title: "Analytics & BI",
        desc: "Dashboards, die die Gegenwart beschreiben — standardmäßig modulübergreifend.",
        items: [
          "Echtzeit-Dashboards je Abteilung",
          "Modulübergreifende Rentabilität: Vertrieb + Projekte + Support + Kosten",
          "KPI-Bibliothek für Vertrieb, Finanzen, Produktion und Support",
          "PDF- und Excel-Exporte auf jedem Bericht",
          "Anpassbare Dashboards je Rolle",
          "Komponierbare Widgets je Arbeitsbereich",
        ],
      },
    ],
    cta: {
      kicker: "MIT IHREN DATEN SEHEN",
      titleA: "Jede Funktion ist",
      titleEm: "gemeinsam",
      titleB: "stärker.",
      sub: "Sehen Sie die Module als ein System in 30 Minuten.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Preise vergleichen", href: "/pricing" },
    },
  },

  pricing: {
    title: "Preise — komplette Suite, eine Plattform | Opseron",
    description:
      "Enterprise-ERP, CRM, MRP und HRM. Kein Modul-Verkauf. Live in unter 24 Stunden.",
    ogTitle: "Enterprise-Grade. Eine Plattform.",
    ogDesc: "Komplette Suite. Kein Modul-Verkauf.",
    hero: {
      kicker: "PREISE",
      titleA: "Eine Plattform,",
      titleEm: "ein",
      titleB: "fairer Preis.",
      sub: "Keine Preise pro Modul. Kein Feature-Verkauf. Sie zahlen pro Benutzer und erhalten die Plattform.",
      ctas: [
        { label: "Demo buchen", href: "/contact" },
        { label: "Mit Vertrieb sprechen", href: "/contact" },
      ],
      note: "Alle Preise in USD, pro Benutzer und Monat. Jährliche Abrechnung. Kostenloses Onboarding.",
    },
    tiers: [
      {
        name: "Essentials",
        price: "Undefined",
        unit: "pro Benutzer / Monat",
        tagline: "Für Teams, die Finanzen, Lager und HR an einem Ort brauchen.",
        features: [
          "Finanzen & Buchhaltung",
          "Lager & Beschaffung",
          "HR-Akten & Urlaub",
          "Dashboards & Berichte",
          "E-Mail-Support",
        ],
        cta: { label: "Demo buchen", href: "/contact", variant: "ghost" },
      },
      {
        name: "Growth",
        price: "Undefined",
        unit: "pro Benutzer / Monat",
        tagline: "Die komplette Suite. Alle Module, ein System. Die Standardwahl.",
        features: [
          "Alles aus Essentials",
          "CRM, Angebote & Marketing",
          "Fertigung (MRP) & Projekte",
          "Service-Desk & Wissensdatenbank",
          "KI-Co-Pilot & Automatisierung",
          "API, Webhooks & Integrationen",
          "Prioritäts-Support",
        ],
        cta: { label: "Demo buchen", href: "/contact" },
        featured: true,
      },
      {
        name: "Enterprise",
        price: "Individuell",
        unit: "Jahresvertrag",
        tagline: "Für Konzerne und regulierte Branchen mit besonderen Anforderungen.",
        features: [
          "Alles aus Growth",
          "Multi-Entity-Konsolidierung",
          "Datenresidenz in Ihrer Region",
          "Individuelle Integrationen & Plugins",
          "Dedizierter Support & SLA",
          "On-Premise-Deployment-Optionen",
        ],
        cta: { label: "Mit Vertrieb sprechen", href: "/contact", variant: "ghost" },
      },
    ],
    compare: {
      label: "DER VERGLEICH",
      title: "Was Sie tatsächlich zahlen",
      lede: "Veröffentlichte Listenpreise für vergleichbare Mittelstands-Editionen, pro Benutzer und Monat.",
      head: ["PLATTFORM", "PREIS / BENUTZER / MONAT", "KOMPLETTE SUITE", "GO-LIVE", "KI-NATIV"],
      rows: [
        ["Opseron", "Undefined", "Ja", "< 24 h", "Ja"],
        ["Odoo Standard", "31 $", "Teilweise", "1–4 Wochen", "Nein"],
        ["HubSpot Sales Pro", "100 $", "Nur CRM", "Tage", "Teilweise"],
        ["Microsoft Dynamics", "110 $", "Ja", "2–6 Monate", "Teilweise"],
        ["SAP S/4HANA Cloud", "150–180 $", "Ja", "6–18 Monate", "Teilweise"],
        ["Salesforce Enterprise", "165 $", "Nur CRM", "2–6 Monate", "Teilweise"],
      ],
    },
    questions: {
      label: "HÄUFIGE FRAGEN",
      title: "Vor jedem Vertrag gestellt",
      items: [
        {
          q: "Gibt es eine kostenlose Testphase?",
          a: "Ja. Buchen Sie eine Demo und wir richten am selben Tag eine Sandbox mit Ihren Szenarien ein. Sie bestimmen die Dauer; die meisten Teams validieren in zwei Wochen.",
        },
        {
          q: "Wie schnell ist das Deployment wirklich?",
          a: "Standard-Deployments gehen in unter 24 Stunden live — inklusive Datenimport, Benutzern, Berechtigungen und Schulung. Komplexe Migrationen dauern länger und werden mit Ihnen geplant.",
        },
        {
          q: "Können wir bestehende Daten migrieren?",
          a: "Ja. Wir importieren aus Excel, CSV und gängigen Formaten und stellen Mapping-Tools für Daten aus anderen ERP- und CRM-Systemen bereit.",
        },
        {
          q: "Wo werden unsere Daten gehostet?",
          a: "Dort, wo es Ihre Compliance verlangt. Wir betreiben mehrere Regionen und bieten kundengewählte Residenz sowie On-Premise-Optionen auf Enterprise-Ebene.",
        },
        {
          q: "Zahlen wir extra für Module?",
          a: "Nein. Jeder Plan enthält die gesamte Plattform. Wir berechnen pro Benutzer, nicht pro Funktion — Wachstum sollte nie Vertragsneuverhandlung bedeuten.",
        },
      ],
    },
    cta: {
      kicker: "OHNE VERPFLICHTUNG",
      titleA: "Start mit einer",
      titleEm: "Demo,",
      titleB: "bleiben für das System.",
      sub: "30 Minuten, Ihre Szenarien, kein Verkaufsdruck. Live in unter 24 Stunden, wenn es Ihnen gefällt.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Preis-FAQ lesen", href: "/pricing#questions" },
    },
  },

  solutions: {
    manufacturing: {
      title: "ERP & MRP für Fertigung | Opseron",
      description:
        "Stücklisten, Arbeitsaufträge, Kapazität, Qualität und Rückverfolgbarkeit — eine Fertigungsplattform, die auch Finanzen, HR und Vertrieb betreibt. Live in unter 24 Stunden.",
      ogTitle: "Fertigung läuft auf einem System.",
      ogDesc: "MRP, Qualität, Finanzen und Vertrieb — endlich zusammen.",
      hero: {
        kicker: "LÖSUNG — FERTIGUNG",
        titleA: "Von der Stückliste zum",
        titleEm: "Endprodukt,",
        titleB: "ein System.",
        sub: "Planen Sie Material aus Kundenaufträgen, ordnen Sie Kapazität, verfolgen Sie Arbeitsaufträge, kontrollieren Sie Qualität — und lassen Sie dieselbe Plattform rechnen, zahlen und berichten.",
        ctas: [
          { label: "Demo buchen", href: "/contact" },
          { label: "Funktionen ansehen", href: "/features#mrp-manufacturing" },
        ],
      },
      challenges: {
        label: "DER SCHMERZ",
        title: "Wo Fertigung normalerweise bricht",
        lede: "Produktionsdaten leben in einer Tabelle, Kosten in der Buchhaltung, Vertrieb im CRM. Das Ergebnis ist überall dasselbe.",
        items: [
          {
            title: "Materialengpässe kommen überraschend",
            desc: "Niemand verbindet Kundenaufträge mit dem Bestand — also wird reaktiv eingekauft.",
          },
          {
            title: "Kapazität ist Raten",
            desc: "Arbeitsplätze werden in Meetings und auf Whiteboards geplant, nicht gegen echte Last.",
          },
          {
            title: "Kosten entdecken sich nach dem Monat",
            desc: "Wenn die Buchhaltung schließt, ist das Margenbild schon falsch.",
          },
          {
            title: "Qualität ist Papierkram",
            desc: "Nonkonformitäten leben in E-Mails, Korrekturmaßnahmen verschwinden.",
          },
        ],
      },
      how: {
        label: "WIE OPSERON HILFT",
        title: "Die Kette von Auftrag zu Kosten",
        lede: "Wenn ein Kundenauftrag bestätigt wird, reagieren Materialplan, Arbeitsaufträge und Kosten — automatisch.",
        items: [
          {
            module: "MRP",
            points: [
              "Materialbedarf aus echten Kundenaufträgen",
              "Kapazitätsplanung je Arbeitsplatz, kalenderbasiert",
              "Arbeitsaufträge mit vollem Lebenszyklus und Statushistorie",
              "Produktionskosten: Material, Arbeit, Gemeinkosten",
            ],
          },
          {
            module: "Qualität",
            points: [
              "Prüfpläne an Arbeitsgängen",
              "NCR und CAPA mit Statusworkflows",
              "Qualitätskennzahlen und Fehler-Pareto",
              "Rückverfolgbarkeit über Los und Seriennummer",
            ],
          },
          {
            module: "Finanzen",
            points: [
              "Lagerkosten (FIFO) synchron zu Bewegungen",
              "Fertigwarenzugang gutschreibt Bestand automatisch",
              "Lieferantenrechnungen gleichen Bestellungen ab",
              "Echte Produktmarge: Kosten gegen Verkauf",
            ],
          },
          {
            module: "Vertrieb & CRM",
            points: [
              "Auftragserfassung mit Bestands- und Zusageprüfung",
              "Zusagetermine basierend auf Kapazität",
              "Angebote werden ohne Doppelerfassung zu Aufträgen",
            ],
          },
        ],
      },
      outcomes: {
        label: "WAS SICH ÄNDERT",
        title: "Der Monat nach dem Go-Live",
        items: [
          "Engpassmeldungen kommen Wochen vor der Lücke",
          "Arbeitsplätze werden gegen echte Last geplant",
          "Produktkosten und Marge jederzeit sichtbar",
          "Jede Nonkonformität führt zu einer Korrekturmaßnahme",
          "Finanzen schließen mit Produktionsdaten bereits drin",
        ],
      },
      stats: [
        { value: "<24 h", label: "bis zu einem laufenden MRP + ERP" },
        { value: "0", label: "Tabellen in der Produktionsschleife" },
        { value: "5×", label: "günstiger als Legacy-Suiten" },
      ],
      other: {
        label: "VERWANDTE LÖSUNGEN",
        title: "Auch für Sie",
        items: [
          {
            title: "Vertrieb & Großhandel",
            desc: "Multi-Warehouse-Bestand, Lose und Aufträge, die zu Rechnungen werden.",
            cta: { label: "Vertrieb entdecken", href: "/solutions/distribution" },
          },
          {
            title: "Dienstleistungen",
            desc: "Projekte, Zeit und Rentabilität für Dienstleister.",
            cta: { label: "Services entdecken", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "WERKSHALLE TRIFFT HAUPTBUCH",
        titleA: "Betreiben Sie Werk und",
        titleEm: "Bücher",
        titleB: "auf einem System.",
        sub: "Sehen Sie die MRP-Kette live in 30 Minuten.",
        primary: { label: "Demo buchen", href: "/contact" },
        secondary: { label: "Preise ansehen", href: "/pricing" },
      },
    },

    distribution: {
      title: "Vertriebs-ERP — Großhandel & Multi-Warehouse | Opseron",
      description:
        "Multi-Warehouse-Bestand, Bestellungen, Lose und Rückverfolgbarkeit, plus Rechnungswesen und Debitoren — eine Plattform für Großhändler. Live in unter 24 Stunden.",
      ogTitle: "Vertrieb ohne Klebeband.",
      ogDesc: "Lager, Aufträge und Rechnungen — ein System.",
      hero: {
        kicker: "LÖSUNG — VERTRIEB & GROSSHANDEL",
        titleA: "Viele Lager.",
        titleEm: "Eine",
        titleB: "Quelle der Wahrheit.",
        sub: "Anforderungen, Ausschreibungen, Bestellungen, Multi-Warehouse-Bestand, Losrückverfolgung — und Rechnungen, die dem Auftrag automatisch folgen.",
        ctas: [
          { label: "Demo buchen", href: "/contact" },
          { label: "Funktionen ansehen", href: "/features#procurement-inventory" },
        ],
      },
      challenges: {
        label: "DER SCHMERZ",
        title: "Wo Vertrieb normalerweise bricht",
        lede: "Bestand in einem System, Aufträge in einem anderen, Buchhaltung woanders ganz.",
        items: [
          {
            title: "Lager sehen sich nicht",
            desc: "Bestandsgenauigkeit hängt davon ab, wer die Tabelle zuletzt aktualisiert hat.",
          },
          {
            title: "Aufträge und Rechnungen doppelt erfasst",
            desc: "Jeder Auftrag wird von Hand zur Rechnung — mit den Fehlern, die das mit sich bringt.",
          },
          {
            title: "Rückverfolgbarkeit ist Papier",
            desc: "Ein Los oder eine Seriennummer später zu finden dauert Stunden.",
          },
          {
            title: "Einkauf ist reaktiv",
            desc: "Meldebestände sind Gefühle, keine Signale.",
          },
        ],
      },
      how: {
        label: "WIE OPSERON HILFT",
        title: "Kaufen, lagern, verkaufen, rechnen — in einer Schleife",
        lede: "Jede Bewegung aktualisiert Bestand, Kosten und Hauptbuch in derselben Transaktion.",
        items: [
          {
            module: "Beschaffung & Lager",
            points: [
              "Multi-Warehouse-Bestand mit präzisen Orten",
              "Rückverfolgbarkeit über Los- und Seriennummern",
              "Meldebestände und automatische Engpassmeldungen",
              "Ausschreibungen mit automatisiertem Vergleich",
            ],
          },
          {
            module: "Commerce",
            points: [
              "Aufträge mit Teillieferungsverfolgung",
              "Auftrag zu Rechnung ohne Doppelerfassung",
              "Retouren sauber abgewickelt",
              "Preislisten und Mengenrabatte je Kunde",
            ],
          },
          {
            module: "Finanzen",
            points: [
              "Kundenrechnungen mit Zahlungsverfolgung",
              "Lieferantenrechnungen gleichen Bestellungen ab",
              "FIFO-Kosten, die nie vom Hauptbuch abweichen",
              "Automatisches Mahnwesen für verspätete Zahlungen",
            ],
          },
          {
            module: "Vertrieb & CRM",
            points: [
              "Kundenhistorie mit Gesundheits-Scores",
              "Angebote in einem Klick zu Aufträgen",
              "Pipelines je Territorium und Team",
            ],
          },
        ],
      },
      outcomes: {
        label: "WAS SICH ÄNDERT",
        title: "Der Monat nach dem Go-Live",
        items: [
          "Bestandsgenauigkeit hängt nicht mehr vom Gedächtnis ab",
          "Rechnungen erscheinen, wenn Aufträge gehen — automatisch",
          "Eine Losnummer ist in Sekunden gefunden, nicht Stunden",
          "Niedrigbestand löst Bestellentwürfe aus",
          "Debitoren folgen sich von selbst",
        ],
      },
      stats: [
        { value: "0", label: "Doppelerfassung zwischen Auftrag und Rechnung" },
        { value: "<24 h", label: "bis zu einem laufenden Vertriebs-ERP" },
        { value: "5×", label: "günstiger als Legacy-Suiten" },
      ],
      other: {
        label: "VERWANDTE LÖSUNGEN",
        title: "Auch für Sie",
        items: [
          {
            title: "Fertigung",
            desc: "Stücklisten, Aufträge und Kapazität für Produzenten-Händler.",
            cta: { label: "Fertigung entdecken", href: "/solutions/manufacturing" },
          },
          {
            title: "Einzelhandel & E-Commerce",
            desc: "Kasse und Online-Kanäle auf demselben Bestand.",
            cta: { label: "Retail entdecken", href: "/solutions/retail" },
          },
        ],
      },
      cta: {
        kicker: "EINE SCHLEIFE, ENDE ZU ENDE",
        titleA: "Kaufen, lagern, verkaufen und",
        titleEm: "rechnen",
        titleB: "in einer Schleife.",
        sub: "Sehen Sie es mit Ihrem Produktkatalog in 30 Minuten.",
        primary: { label: "Demo buchen", href: "/contact" },
        secondary: { label: "Preise ansehen", href: "/pricing" },
      },
    },

    services: {
      title: "ERP für Dienstleistungen & Consulting | Opseron",
      description:
        "Projekte, Zeiterfassung, Budgets und Rentabilität — mit CRM, Rechnungswesen und HR darum herum. Eine Plattform für Beratungen, Agenturen und IT-Dienstleister.",
      ogTitle: "Dienstleistungen leben von Projekten — und Margen.",
      ogDesc: "Projekte, Zeit, Budgets und Rechnungen in einem System.",
      hero: {
        kicker: "LÖSUNG — DIENSTLEISTUNGEN",
        titleA: "Jede Stunde,",
        titleEm: "jede Marge,",
        titleB: "verbucht.",
        sub: "Projekte mit Meilensteinen und Budgets, Zeiterfassung, die die Abrechnung speist, und Rentabilität je Kunde und Engagement.",
        ctas: [
          { label: "Demo buchen", href: "/contact" },
          { label: "Funktionen ansehen", href: "/features#projects-services" },
        ],
      },
      challenges: {
        label: "DER SCHMERZ",
        title: "Wo Dienstleistungen normalerweise brechen",
        lede: "Die Arbeit passiert in einem Tool, die Abrechnung in einem anderen, und niemand kennt die echte Marge vor der Jahresreview.",
        items: [
          {
            title: "Zeit wird gesammelt, nicht erfasst",
            desc: "Stundenzettel kommen spät und werden aus dem Gedächtnis korrigiert.",
          },
          {
            title: "Abrechnung ist monatlicher Stress",
            desc: "Rechnungen werden aus Notizen und E-Mail-Verläufen zusammengebaut.",
          },
          {
            title: "Margen sind ein Rätsel",
            desc: "Kosten, Zeit und Erlöse leben an drei Orten.",
          },
          {
            title: "Talent und Pipeline sprechen nicht",
            desc: "Einstellungspläne ignorieren die Lieferprognose.",
          },
        ],
      },
      how: {
        label: "WIE OPSERON HILFT",
        title: "Von der Chance zur Marge — verbunden",
        lede: "Eine gewonnene Chance wird zum Projekt. Erfasste Zeit wird zur Rechnung. Kosten und Erlöse landen in einer Margin-Zahl.",
        items: [
          {
            module: "Projekte",
            points: [
              "Meilensteine, Aufgaben und Abhängigkeiten",
              "Zeiterfassung je Aufgabe, Mitglied und Projekt",
              "Budgets mit Ist vs. Plan",
              "Automatische Umwandlung gewonnener Deals in Projekte",
            ],
          },
          {
            module: "Finanzen",
            points: [
              "Stundenzettelgesteuerte Abrechnung",
              "Spesengenehmigung und -erstattung",
              "Rentabilität je Projekt, Kunde und Service-Linie",
              "Multi-Währung für grenzüberschreitende Engagements",
            ],
          },
          {
            module: "HR",
            points: [
              "Auslastungs-Sicht je Berater",
              "Urlaub gegen Projekte geplant",
              "Leistung und Ziele gekoppelt an Lieferung",
            ],
          },
          {
            module: "CRM & CPQ",
            points: [
              "Chancen-Pipeline mit Prognosen",
              "Angebote mit Aufwands- und Satzbasierten Preisen",
              "Verlängerungsverfolgung für Retainer",
            ],
          },
        ],
      },
      outcomes: {
        label: "WAS SICH ÄNDERT",
        title: "Das Quartal nach dem Go-Live",
        items: [
          "Rechnungen verlassen das Haus in derselben Woche wie die Zeit",
          "Marge ist je Engagement an jedem Tag sichtbar",
          "Auslastung steuert Personalentscheidungen",
          "Retainer verlängern pünktlich, automatisch verfolgt",
          "Finanzen schließen in Tagen, nicht Wochen",
        ],
      },
      stats: [
        { value: "1", label: "System für Projekte, Zeit und Abrechnung" },
        { value: "0", label: "monatlicher Rechnungs-Stress" },
        { value: "5×", label: "günstiger als Legacy-Suiten" },
      ],
      other: {
        label: "VERWANDTE LÖSUNGEN",
        title: "Auch für Sie",
        items: [
          {
            title: "Einzelhandel & E-Commerce",
            desc: "Direkt- und Online-Verkauf auf derselben Plattform.",
            cta: { label: "Retail entdecken", href: "/solutions/retail" },
          },
          {
            title: "Vertrieb & Großhandel",
            desc: "Auftrags- und Lagerflüsse, die das Hauptbuch speisen.",
            cta: { label: "Vertrieb entdecken", href: "/solutions/distribution" },
          },
        ],
      },
      cta: {
        kicker: "STUNDEN REIN, MARGE RAUS",
        titleA: "Erfassen Sie die Stunden.",
        titleEm: "Kennen",
        titleB: "Sie die Marge.",
        sub: "Sehen Sie die Service-Kette live in 30 Minuten.",
        primary: { label: "Demo buchen", href: "/contact" },
        secondary: { label: "Preise ansehen", href: "/pricing" },
      },
    },

    retail: {
      title: "Retail- & E-Commerce-ERP — ein Bestand, alle Kanäle | Opseron",
      description:
        "POS, Online-Aufträge, Lager und Rechnungen auf einer Plattform. Kanäle abgleichen, Bedarf prognostizieren und Kunden ohne Doppelerfassung bedienen.",
      ogTitle: "Alle Kanäle. Ein Bestand.",
      ogDesc: "Retail und E-Commerce auf einem System.",
      hero: {
        kicker: "LÖSUNG — EINZELHANDEL & E-COMMERCE",
        titleA: "Alle Kanäle.",
        titleEm: "Ein",
        titleB: "Bestand.",
        sub: "Laden, online, Großhandel — ein Inventar, ein Hauptbuch, eine Kundenakte. Verkaufen Sie überall ohne Doppelerfassung.",
        ctas: [
          { label: "Demo buchen", href: "/contact" },
          { label: "Funktionen ansehen", href: "/features#crm-sales" },
        ],
      },
      challenges: {
        label: "DER SCHMERZ",
        title: "Wo Retail normalerweise bricht",
        lede: "Kanäle vermehren sich schneller als die Tools, die sie verwalten sollen.",
        items: [
          {
            title: "Kanäle teilen keinen Bestand",
            desc: "Online verkaufen, was im Laden schon verkauft ist — Tagesgeschäft.",
          },
          {
            title: "Abgleich ist Handarbeit",
            desc: "Zahlungen aus vier Kanälen werden von Hand gematcht.",
          },
          {
            title: "Kunden sind Fragmente",
            desc: "Derselbe Käufer existiert in drei Systemen mit drei Historien.",
          },
          {
            title: "Bedarf ist ein Raten",
            desc: "Nachbestellt wird, wenn das Regal schon leer ist.",
          },
        ],
      },
      how: {
        label: "WIE OPSERON HILFT",
        title: "Ein Inventar, alle Kanäle",
        lede: "Jeder Verkauf bucht denselben Bestand ab, speist dasselbe Hauptbuch und aktualisiert dieselbe Kundenakte — egal wo er passiert.",
        items: [
          {
            module: "Commerce",
            points: [
              "Aufträge aller Kanäle in einer Warteschlange",
              "Auftrag-zu-Rechnung-Automatisierung",
              "Retouren gegen den Originalauftrag",
              "Preislisten je Kanal und Kunde",
            ],
          },
          {
            module: "Lager",
            points: [
              "Echtzeit-Bestand über Läden und Lager",
              "Umbuchungen zwischen Standorten",
              "Bedarfprognosen je SKU",
              "Inventurzählungen, die Abweichungen früh finden",
            ],
          },
          {
            module: "CRM & Marketing",
            points: [
              "Eine Kundenakte je Käufer",
              "Verhaltens-Scoring und Segmente",
              "Kampagnen mit Attribution",
              "Kundenhistorie für Treueprogramme",
            ],
          },
          {
            module: "Finanzen",
            points: [
              "Umsatz-Reporting je Kanal",
              "Zahlungsabgleich je Kanal",
              "Lieferantenrechnungen gleichen Bestellungen ab",
              "Multi-Währung für grenzüberschreitenden Verkauf",
            ],
          },
        ],
      },
      outcomes: {
        label: "WAS SICH ÄNDERT",
        title: "Der Monat nach dem Go-Live",
        items: [
          "Überverkäufe enden — Bestand ist per Design geteilt",
          "Abgleichszeit sinkt um eine Größenordnung",
          "Die Historie eines Käufers ist eine Akte, nicht drei",
          "Nachbestellungen folgen Prognosen",
          "Monatsabschluss enthält alle Kanäle",
        ],
      },
      stats: [
        { value: "1×", label: "Bestand einmal gezählt, überall gültig" },
        { value: "<24 h", label: "bis zu einem laufenden Retail-ERP" },
        { value: "5×", label: "günstiger als Legacy-Suiten" },
      ],
      other: {
        label: "VERWANDTE LÖSUNGEN",
        title: "Auch für Sie",
        items: [
          {
            title: "Vertrieb & Großhandel",
            desc: "Der Multi-Warehouse-Fluss für das Rückgrat Ihres Geschäfts.",
            cta: { label: "Vertrieb entdecken", href: "/solutions/distribution" },
          },
          {
            title: "Dienstleistungen",
            desc: "Projekte und Abrechnung für serviceorientierte Händler.",
            cta: { label: "Services entdecken", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "ÜBERALL VERKAUFEN, EINMAL ZÄHLEN",
        titleA: "Ein Bestand.",
        titleEm: "Alle",
        titleB: "Kanäle.",
        sub: "Sehen Sie die Retail-Kette live in 30 Minuten.",
        primary: { label: "Demo buchen", href: "/contact" },
        secondary: { label: "Preise ansehen", href: "/pricing" },
      },
    },
  },

  security: {
    title: "Sicherheit & Compliance — DSGVO-ready | Opseron",
    description:
      "Verschlüsselung, rollenbasierter Zugriff, Zeilen-Isolation und unveränderliche Audit-Logs. Datenschutz durch Design. Datenresidenz in der Region Ihrer Wahl.",
    ogTitle: "Vertrauen ist ein Feature, kein Add-on.",
    ogDesc: "Verschlüsselung, Isolation, unveränderliches Audit. Eingebaut.",
    hero: {
      kicker: "SICHERHEIT & COMPLIANCE",
      titleA: "Vertrauen wird",
      titleEm: "konstruiert,",
      titleB: "nicht versprochen.",
      sub: "Rollenbasierter Zugriff, Zeilen-Isolation, unveränderliche Audit-Trails und Verschlüsselung — im Kern der Plattform, nicht nachträglich angeschraubt.",
      ctas: [
        { label: "Demo buchen", href: "/contact" },
        { label: "Plattform-Doku lesen", href: "/platform" },
      ],
    },
    pillars: {
      label: "DIE SÄULEN",
      title: "Sicherheit als Architektur",
      lede: "Jeder Datenpfad läuft durch dieselben Kontrollen — es gibt keine Hintertür, die ein Modul überspringen könnte.",
      items: [
        {
          title: "Zugriffskontrolle",
          desc: "Berechtigungen sind rollenbasiert auf Modul- und Datensatzebene, mit Zeilen-Isolation je Einheit und Standort.",
          bullets: ["RBAC auf jeder Route", "Zeilen-Isolation je Einheit/Standort", "Least-Privilege-Standard"],
        },
        {
          title: "Unveränderliches Audit",
          desc: "Jede sensible Aktion wird in einem manipulationssicheren, kettenverankerten Audit-Log erfasst.",
          bullets: ["Merkle-verkettete Audit-Wurzeln", "Kein Löschen, kein stilles Editieren", "Vollständige Historie je Datensatz"],
        },
        {
          title: "Verschlüsselung",
          desc: "Daten sind in Transit und at Rest verschlüsselt; die Schlüsselverwaltung übernimmt die Plattform.",
          bullets: ["TLS in Transit", "Verschlüsselung at Rest", "Sichere Secret-Handhabung"],
        },
        {
          title: "Datenschutz",
          desc: "Verarbeitung nach DSGVO und vergleichbaren Regimen, mit Betroffenenrechten durch Design.",
          bullets: ["DSGVO-ready Workflows", "Datensubjekt-Rechte", "Suppression- und Consent-Management"],
        },
        {
          title: "Datenresidenz",
          desc: "Wählen Sie die Region, in der Ihre Daten leben. Export jederzeit in offenen Formaten.",
          bullets: ["Kundengewählte Regionen", "Offene Exportformate", "On-Premise-Optionen für Enterprise"],
        },
        {
          title: "Operative Sicherheit",
          desc: "Backups, Monitoring und Sicherheitsupdates sind Teil der Plattform, nicht Ihr Problem.",
          bullets: ["Automatisierte Backups", "Verfügbarkeits-Monitoring", "Dependency- und Security-Patching"],
        },
      ],
    },
    ops: {
      label: "BETRIEB",
      title: "Was es am Laufen hält",
      lede: "Dieselbe Engineering-Disziplin, die die Plattform schnell macht, hält sie auch sicher.",
      items: [
        {
          title: "Backup & Recovery",
          desc: "Automatisierte Backups mit getesteten Wiederherstellungsverfahren und Point-in-Time-Restore.",
        },
        {
          title: "Monitoring & Alerts",
          desc: "Health-, Latenz- und Fehler-Tracking über die gesamte Plattform, mit proaktiver Alarmierung.",
        },
        {
          title: "Updates ohne Ausfall",
          desc: "Kontinuierliches Deployment ohne Downtime und geplante Wartungsfenster.",
        },
        {
          title: "Zugriffsreviews",
          desc: "Administrative Aktionen werden protokolliert und geprüft; Berechtigungen folgen Rollen, nicht Gewohnheiten.",
        },
      ],
    },
    compliance: {
      label: "COMPLIANCE",
      title: "Regulierungstauglich, weltweit",
      lede: "Opseron ist so gebaut, dass Compliance-Programme darauf aufsetzen können — nicht so, dass Compliance Ihr Projekt wird.",
      items: [
        {
          title: "DSGVO",
          desc: "Verarbeitungsregister, Export- und Lösch-Workflows sowie Audit-Trails, die Rechenschaft stützen.",
        },
        {
          title: "Lokale Steuerregeln",
          desc: "Steuersätze, gesetzliche Abzüge und Meldevorschriften pro Land konfigurierbar — MwSt., Umsatzsteuer, Sozialbeiträge.",
        },
        {
          title: "Betroffenenrechte",
          desc: "Auskunft, Berichtigung und Löschung werden durch die Plattform unterstützt, inklusive Einwilligungsmanagement.",
        },
        {
          title: "Vertragliche Garantien",
          desc: "Enterprise-Vereinbarungen enthalten Datenverarbeitungsklauseln, Verfügbarkeitszusagen und Security-Addenda.",
        },
      ],
    },
    cta: {
      kicker: "AUDITIEREN SIE UNS",
      titleA: "Sehen Sie die",
      titleEm: "Kontrollen",
      titleB: "in der Demo.",
      sub: "30 Minuten, Ihre Szenarien — inklusive Sicherheitsarchitektur.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Mit Vertrieb sprechen", href: "/contact" },
    },
  },

  about: {
    title: "Über Opseron — das Unternehmen hinter der Plattform",
    description:
      "Opseron existiert, weil Unternehmen auf einem System laufen sollten, nicht auf einem Flickwerk aus Tools. Erfahren Sie mehr über Mission, Prinzipien und Engineering.",
    hero: {
      kicker: "ÜBER OPSERON",
      titleA: "Unternehmen sollten auf",
      titleEm: "einem",
      titleB: "System laufen.",
      sub: "Wir bauen das Betriebssystem für Unternehmen: CRM, ERP, MRP, HRM und BI auf einem Datenmodell, zu einem Preis, den ein Mittelständler wirklich zahlen kann.",
    },
    story: {
      label: "DIE GESCHICHTE",
      title: "Von Grund auf gebaut, nicht zusammengestückelt",
      paragraphs: [
        "Opseron begann mit einer einfachen Beobachtung: Die meisten Unternehmen haben kein Software-Problem, sie haben ein Verstreuungs-Problem. Acht Tools, zwölf Logins, fünf Tabellen — und die Person, die sie verbindet, ist meist eine Mitarbeiterin mit Vollzeitjob.",
        "Also bauten wir das Gegenteil: ein Datenmodell, umhüllt von einem Event-Bus, in dem jedes Modul dieselben Kunden, Produkte, Teams und Ereignisse teilt. Ein Angebot wird zum Auftrag, ein Auftrag zur Rechnung, eine Rechnung zur Buchung — automatisch, jedes Mal, ohne Menschen dazwischen.",
        "Wir sind ein engineeringgeführtes Unternehmen, das nirgendwo und überall zugleich zu Hause ist. Unser Team arbeitet weltweit, die Plattform läuft auf der Infrastruktur Ihrer Wahl, und das Produkt wird vorgeführt, nicht versprochen.",
      ],
    },
    numbers: [
      { value: "24+", label: "Module auf einem Datenmodell" },
      { value: "30+", label: "Dienste hinter der API" },
      { value: "6", label: "Oberflächensprachen, volles RTL" },
      { value: "<24 h", label: "Standard-Deployment" },
    ],
    values: {
      label: "DIE WERTE",
      title: "Wofür wir optimieren",
      items: [
        {
          title: "Keine Doppelerfassung",
          desc: "Jede Funktion wird an einer Frage gemessen: Beseitigt sie Tipparbeit — oder fügt sie hinzu?",
        },
        {
          title: "Eine Quelle der Wahrheit",
          desc: "Daten werden einmal geschrieben und überall vertraut. Keine Stammdaten-Duelle, keine Abgleich-Rätsel.",
        },
        {
          title: "Immer Echtzeit",
          desc: "Batch-Denken ist für Batch-Unternehmen. Die Plattform reagiert auf Ereignisse.",
        },
        {
          title: "Kundengeschwindigkeit",
          desc: "Der Sinn von Software ist, dass Montag besser ist als Freitag. Wir liefern entsprechend.",
        },
      ],
    },
    principles: {
      label: "DIE PRINZIPIEN",
      title: "Wie wir bauen",
      items: [
        "Klein liefern, oft liefern — kontinuierliche, nicht-brechende Deployments.",
        "Standardmäßig offen — API, Webhooks und Exports sind First-Class-Bürger.",
        "Sicherheit ist Architektur, keine Checkliste.",
        "Menschen in der Schleife — Automatisierung schlägt vor, Menschen entscheiden.",
        "Die Plattform soll langweilig zu betreiben sein: Backups, Monitoring und Updates erledigt.",
      ],
    },
    cta: {
      kicker: "KOMMEN SIE VORBEI",
      titleA: "Treffen Sie das",
      titleEm: "System,",
      titleB: "nicht die Slides.",
      sub: "Eine funktionierende Plattform, Ihre Szenarien, dreißig Minuten.",
      primary: { label: "Demo buchen", href: "/contact" },
      secondary: { label: "Blog lesen", href: "/blog" },
    },
  },

  contact: {
    title: "Opseron kontaktieren — Demo oder Vertrieb",
    description:
      "Buchen Sie eine 30-Minuten-Demo mit Ihren Szenarien oder sprechen Sie mit unserem Team über Preise, Migration und Deployment. Antwort innerhalb von 24 Stunden.",
    hero: {
      kicker: "KONTAKT",
      titleA: "Sprechen Sie mit",
      titleEm: "Menschen,",
      titleB: "die liefern.",
      sub: "Demo buchen, Migrationsfragen stellen oder einfach eine schwierige Frage — eine echte Person antwortet innerhalb von 24 Stunden.",
    },
    form: {
      name: "Vollständiger Name",
      email: "Geschäftliche E-Mail",
      company: "Unternehmen",
      size: "Unternehmensgröße",
      sizes: ["1–19 Personen", "20–99 Personen", "100–499 Personen", "500–999 Personen", "1.000+ Personen"],
      country: "Land / Region",
      message: "Was möchten Sie auf einem System betreiben?",
      messagePlaceholder: "z. B. Vertrieb, Fertigung und Finanzen für ein 120-Personen-Unternehmen...",
      submit: "Nachricht senden",
      submitMailto: "Senden",
      error: "Bitte füllen Sie Name, E-Mail und Nachricht aus.",
      success: "Danke — Ihre Nachricht ist in Ihrer E-Mail-App bereit. Wir antworten innerhalb von 24 Stunden.",
      required: "Pflichtfeld",
    },
    info: {
      label: "DIREKTE LINIEN",
      title: "Oder schreiben Sie uns direkt",
      lede: "Für alles andere gibt es Menschen.",
      items: [
        { title: "Vertrieb", desc: "sales@opseron.com", href: "mailto:sales@opseron.com" },
        { title: "Allgemein", desc: "hello@opseron.com", href: "mailto:hello@opseron.com" },
        { title: "Plattform", desc: "Plattform entdecken", href: "/platform" },
        { title: "Doku", desc: "Entwickler- & Admin-Dokumentation", href: "https://github.com/init-abdellm/opseron" },
      ],
    },
    response: {
      label: "ANTWORTZEITEN",
      title: "Was als Nächstes passiert",
      items: [
        { title: "24 Stunden", desc: "Ein Mensch antwortet auf Ihre Nachricht — kein Bot, keine Sequenz." },
        { title: "Demo in derselben Woche", desc: "Wir planen Ihre 30-Minuten-Demo mit einem Ingenieur, der das Produkt kennt." },
        { title: "Deployment in 24 Stunden", desc: "Wenn Sie weitermachen möchten, wird aus Ihrer Sandbox Ihr Produktionssystem." },
      ],
    },
  },

  blogIndex: {
    title: "Blog — ein Unternehmen auf einem System führen | Opseron",
    description:
      "Praktische Texte zu ERP, CRM, MRP, HR, Datenschutz und Operations ohne Tool-Verstreuung. Vom Opseron-Team.",
    hero: {
      kicker: "DAS JOURNAL",
      titleA: "Notizen zum guten",
      titleEm: "Führen",
      titleB: "eines Unternehmens.",
      sub: "Praktische Texte zu Operations, Software und der Mathematik der Tool-Verstreuung. Keine Pressemitteilungen.",
    },
    readTime: "Min. Lesezeit",
    noPosts: "Noch keine Artikel in dieser Sprache. Die englische Ausgabe hat mehr.",
    backToBlog: "Zurück zum Journal",
    categories: ["Operations", "ERP", "MRP", "Compliance"],
  },

  notFound: {
    kicker: "FEHLER 404 — KOORDINATEN VERLOREN",
    titleA: "Diese Seite",
    titleEm: "existiert",
    titleB: "nicht.",
    sub: "Das System hat an dieser Adresse nichts gefunden. Alles andere läuft normal.",
    home: { label: "Zurück zur Startseite", href: "/" },
    explore: { label: "Plattform entdecken", href: "/platform" },
  },

  legal: {
    privacy: {
      title: "Datenschutzerklärung | Opseron",
      description: "Wie Opseron Technologies personenbezogene Daten erhebt, nutzt und schützt — DSGVO- und CNDP-konform (Loi 09-08).",
      heading: "Datenschutzerklärung",
      updated: "Zuletzt aktualisiert: 4. August 2026",
      intro: "Diese Erklärung beschreibt, wie Opseron Technologies (Opseron, wir) personenbezogene Daten erhebt, nutzt und schützt, wenn Sie unsere Website besuchen oder die Opseron-Plattform verwenden.",
      sections: [
        {
          heading: "Wer wir sind",
          body: "Opseron Technologies ist das Unternehmen, das diese Website und die Opseron-Plattform betreibt. Bei Datenschutzfragen wenden Sie sich an hello@opseron.com — eine Person antwortet.",
        },
        {
          heading: "Was wir erheben",
          body: "Wir erheben die Informationen, die Sie uns geben, sowie die Informationen, die durch Ihre Nutzung des Dienstes entstehen.",
          list: [
            "Kontodaten: Name, geschäftliche E-Mail, Unternehmen und Zugangsdaten.",
            "Nutzungsdaten: besuchte Seiten, genutzte Funktionen, Aktivität und Leistungsmerkmale.",
            "Transaktionsdaten: Bestellungen, Rechnungen und Supportanfragen.",
            "Kommunikation: Nachrichten über Formulare oder E-Mail.",
            "Endkundendaten: Wenn Sie Kunde eines unserer Kunden sind, verarbeiten wir diese Daten im Auftrag dieses Kunden im Rahmen eines Auftragsverarbeitungsvertrags.",
          ],
        },
        {
          heading: "Wofür wir sie nutzen",
          body: "Wir nutzen personenbezogene Daten, um den Dienst bereitzustellen, ihn abzusichern, Support zu leisten, das Produkt zu verbessern und — mit Ihrer Einwilligung — Produktneuigkeiten zu senden.",
          list: [
            "Betrieb, Wartung und Absicherung der Plattform.",
            "Support und Beantwortung von Anfragen.",
            "Dienstbenachrichtigungen und, mit Einwilligung, Marketing.",
            "Nutzungsanalyse zur Verbesserung von Leistung und Funktionen.",
            "Einhaltung gesetzlicher Verpflichtungen.",
          ],
        },
        {
          heading: "Rechtsgrundlagen",
          body: "Wir verarbeiten personenbezogene Daten auf folgender Grundlage: Vertragserfüllung, berechtigtes Interesse, Einwilligung und gesetzliche Verpflichtung. Sie können eine Einwilligung jederzeit widerrufen.",
        },
        {
          heading: "Weitergabe und Auftragsverarbeiter",
          body: "Wir verkaufen niemals personenbezogene Daten. Wir teilen Daten mit Auftragsverarbeitern, die uns beim Betrieb des Dienstes helfen (Hosting, E-Mail-Zustellung, Supporttools), auf vertraglicher Grundlage, die sie an Ihre Weisungen bindet. Eine vollständige Liste der Unterauftragsverarbeiter ist auf Anfrage erhältlich.",
        },
        {
          heading: "Aufbewahrung und Sicherheit",
          body: "Daten werden nur so lange aufbewahrt, wie es für die genannten Zwecke oder gesetzlich erforderlich ist. Daten werden während der Übertragung und im Ruhezustand verschlüsselt; der Zugriff ist rollenbasiert und geprüft. Im Fall einer Datenschutzverletzung benachrichtigen wir Sie und die zuständigen Behörden wie gesetzlich vorgeschrieben.",
          list: [
            "Verschlüsselung während der Übertragung (TLS) und im Ruhezustand.",
            "Rollenbasierte Zugriffskontrolle und Prüfprotokolle.",
            "Automatisierte Backups mit getesteter Wiederherstellung.",
            "Löschung auf Anfrage, ohne stilles Aufbewahren.",
          ],
        },
        {
          heading: "Ihre Rechte",
          body: "Je nach Ihrem Standort haben Sie möglicherweise das Recht auf Auskunft, Berichtigung, Löschung oder Export Ihrer Daten, auf Widerspruch und Einschränkung der Verarbeitung sowie auf Datenübertragbarkeit. Wir gewähren diese Rechte nach DSGVO (Europa) und CNDP Loi 09-08 (Marokko), auch für Endkunden unserer Kunden, über den Kunden.",
          list: [
            "Recht auf Auskunft",
            "Recht auf Berichtigung",
            "Recht auf Löschung",
            "Recht auf Datenübertragbarkeit",
            "Recht auf Widerspruch und Einschränkung",
          ],
        },
        {
          heading: "Cookies und ähnliche Technologien",
          body: "Wir verwenden notwendige Cookies für den Betrieb des Dienstes und optionale Analyse-Cookies, um die aggregierte Nutzung zu verstehen. Sie können Cookies in Ihrem Browser kontrollieren; die Plattform funktioniert ohne optionale Cookies.",
        },
        {
          heading: "Internationale Übertragungen",
          body: "Wir bieten Datenresidenz in der Region Ihrer Wahl. Wo Daten grenzüberschreitend übertragen werden, stützen wir uns auf Standardvertragsklauseln und gleichwertige Garantien.",
        },
        {
          heading: "Änderungen dieser Erklärung",
          body: "Wir können diese Erklärung mit der Weiterentwicklung des Dienstes aktualisieren. Wesentliche Änderungen werden auf dieser Seite und, wo erforderlich, per E-Mail angekündigt. Das oben genannte Datum zeigt jeweils die aktuelle Fassung.",
        },
      ],
      contact: "Fragen zu dieser Erklärung oder Ihren Daten? Schreiben Sie uns — wir antworten innerhalb von 72 Stunden.",
    },
    terms: {
      title: "Allgemeine Geschäftsbedingungen | Opseron",
      description: "Die Bedingungen für die Nutzung von opseron.com und der Opseron-Plattform durch Kunden und Besucher.",
      heading: "Allgemeine Geschäftsbedingungen",
      updated: "Zuletzt aktualisiert: 4. August 2026",
      intro: "Diese Bedingungen regeln Ihre Nutzung der Opseron-Plattform und dieser Website. Mit der Erstellung eines Kontos oder der Nutzung des Dienstes akzeptieren Sie sie. Für Kunden bilden der Auftrag und diese Bedingungen gemeinsam die Vereinbarung.",
      sections: [
        {
          heading: "Der Dienst",
          body: "Opseron bietet eine integrierte Business-Management-Plattform (ERP, CRM, MRP, HRM und mehr) über das Internet an. Wir verbessern sie fortlaufend: Funktionen können mit angemessener Ankündigung ergänzt, geändert oder entfernt werden.",
        },
        {
          heading: "Konten und Zugriff",
          body: "Sie sind verantwortlich für die Konten in Ihrem Arbeitsbereich, einschließlich der Handlungen Ihrer Benutzer und der Vertraulichkeit der Zugangsdaten. Wir können Zugriffe sperren, die gegen diese Bedingungen verstoßen.",
          list: [
            "Ein Konto pro Person mit rollenbasierten Berechtigungen.",
            "Zugangsdaten vertraulich halten; Missbrauch umgehend melden.",
            "Korrekte Unternehmens- und Abrechnungsdaten angeben.",
          ],
        },
        {
          heading: "Gebühren und Zahlung",
          body: "Tarife werden pro Benutzer und Monat (oder laut Vereinbarung) abgerechnet. Rechnungen sind zu den genannten Bedingungen fällig. Verspätete Zahlung kann nach Ankündigung zur Sperrung führen. Preisänderungen für den nächsten Verlängerungszeitraum werden mindestens 30 Tage im Voraus angekündigt.",
        },
        {
          heading: "Zulässige Nutzung",
          body: "Sie dürfen den Dienst nicht nutzen, um gegen Gesetze zu verstoßen, unaufgeforderte Werbebotschaften zu senden, rechtswidrige Inhalte zu speichern oder sich unbefugten Zugriff auf die Plattform, unsere Systeme oder Daten anderer Kunden zu verschaffen.",
          list: [
            "Keine rechtswidrigen oder verletzenden Inhalte.",
            "Kein Spam oder Missbrauch von Nachrichtenfunktionen.",
            "Kein Sondieren, Scraping oder unbefugte Automatisierung.",
            "Keine Reverse Engineering über das gesetzlich Erlaubte hinaus.",
          ],
        },
        {
          heading: "Kundendaten",
          body: "Die Daten, die Sie in die Plattform eingeben, gehören Ihnen. Wir verarbeiten sie zur Erbringung des Dienstes, verkaufen sie nicht und löschen sie bei Beendigung. Als Auftragsverarbeiter der Endkundendaten unserer Kunden folgen wir deren Weisungen im Rahmen des Auftragsverarbeitungsvertrags.",
        },
        {
          heading: "Verfügbarkeit und Support",
          body: "Wir streben eine monatliche Verfügbarkeit von 99,9 % für die Plattform an, ausgenommen geplante Wartungen. Standardtarife enthalten Support mit genannten Reaktionszeiten; Enterprise-Vereinbarungen ergänzen dedizierte SLAs und Ansprechpartner.",
        },
        {
          heading: "Geistiges Eigentum",
          body: "Die Plattform, ihre Gestaltung und Dokumentation gehören Opseron Technologies. Sie behalten alle Rechte an Ihren Daten. Wir gewähren Ihnen während Ihrer Abonnementslaufzeit ein nicht ausschließliches, nicht übertragbares Nutzungsrecht des Dienstes für Ihr Unternehmen.",
        },
        {
          heading: "Vertraulichkeit",
          body: "Jede Partei behandelt die nicht-öffentlichen Informationen der anderen Partei vertraulich. Dies umfasst Ihre Daten, unsere Preise und Architektur sowie alles, was als vertraulich gekennzeichnet ist oder vernünftigerweise als solches gilt.",
        },
        {
          heading: "Haftungsbeschränkung",
          body: "Der Dienst wird mit angemessener Sorgfalt erbracht. Soweit gesetzlich zulässig, ist unsere Gesamthaftung auf die Gebühren begrenzt, die Sie in den zwölf Monaten vor dem Anspruch gezahlt haben. Wir haften nicht für mittelbare oder Folgeschäden, einschließlich entgangenem Gewinn oder Datenverlust.",
        },
        {
          heading: "Laufzeit und Kündigung",
          body: "Ihr Abonnement verlängert sich um die vereinbarte Laufzeit. Sie können zum Verlängerungstermin kündigen; der Arbeitsbereich bleibt bis zum Ende des bezahlten Zeitraums verfügbar und Ihre Daten können bis zur Schließung des Kontos exportiert werden. Wir können mit Ankündigung kündigen, wenn Sie diese Bedingungen verletzen und die Verletzung nicht innerhalb von 30 Tagen beheben.",
        },
        {
          heading: "Änderungen und anwendbares Recht",
          body: "Wir können diese Bedingungen mit angemessener Ankündigung aktualisieren; die weitere Nutzung nach der Ankündigung gilt als Zustimmung. Diese Bedingungen unterliegen dem Recht des Königreichs Marokko; die Parteien unterwerfen sich der Gerichtsbarkeit seiner Gerichte.",
        },
      ],
      contact: "Fragen zu diesen Bedingungen? Schreiben Sie uns — wir beantworten jede Nachricht.",
    },
  },
};

export default content;
