import type { PageContent } from "../types";

const content: PageContent = {
  home: {
    title: "Opseron — ERP, CRM, MRP et RH sur une seule plateforme",
    description:
      "Opseron réunit ERP, CRM, MRP, RH, SCM et BI sur une seule plateforme. Les devis deviennent des commandes, les commandes des factures — automatiquement. Opérationnel en moins de 24 h, au prix du mid-market.",
    ogTitle: "Toutes les opérations. Un seul système.",
    ogDesc:
      "CRM, ERP, MRP, RH et BI sur un même modèle de données. Zéro ressaisie. Opérationnel en moins de 24 h.",
    hero: {
      kicker: "LE SYSTÈME D'EXPLOITATION DE L'ENTREPRISE",
      titleA: "Toutes les opérations.",
      titleEm: "Un seul",
      titleB: "système.",
      sub: "Opseron réunit CRM, ERP, MRP, RH, SCM et BI sur une seule plateforme — un devis devient une commande, une commande devient une facture, et rien n'est jamais saisi deux fois.",
      ctas: [
        { label: "Réserver une démo", href: "/contact" },
        { label: "Découvrir la plateforme", href: "/platform" },
      ],
      note: "Sans carte bancaire. Déploiement en moins de 24 h.",
      trust: [
        "Opérationnel en < 24 h",
        "5× moins cher que les suites héritées",
        "6 langues · RTL complet",
        "IA native au cœur",
      ],
    },
    console: {
      caption: "FIG. 01 — CONSOLE D'OPÉRATIONS EN DIRECT",
      label: "CONSOLE D'OPÉRATIONS",
      statusLabel: "TOUS LES SYSTÈMES",
      statusValue: "NOMINAL",
      healthLabel: "SANTÉ DE LA SUITE",
      healthValue: "98,4 %",
      colLead: "PROSPECT",
      colPipeline: "PIPELINE",
      colDelivered: "LIVRÉ",
      kpiOrders: "COMMANDES AUJOURD'HUI",
      kpiRevenue: "CA (DEPUIS DÉBUT D'ANNÉE)",
      kpiWip: "ORDRE DE FABRICATION",
      kpiSlots: "CAPACITÉ",
      feedTitle: "FLUX D'ÉVÉNEMENTS — TOUS LES MODULES, UN SEUL PIPE",
      feed: [
        { time: "09:41", text: "Devis Q-2041 accepté · commande créée · stock réservé" },
        { time: "09:52", text: "OF-1042 terminé · produits finis crédités en ENT-01" },
        { time: "10:07", text: "Commande OR-883 expédiée · facture générée · taxes appliquées" },
        { time: "10:19", text: "Facture INV-521 payée · écriture comptable passée · rapprochée" },
        { time: "10:33", text: "Alerte stock : réf. TEX-2201 sous le seuil · bon de commande préparé" },
      ],
    },
    ticker: [
      "CRM", "ERP", "MRP", "RH", "SCM", "BI", "CPQ", "FINANCE",
      "SERVICE DESK", "ACHATS", "FABRICATION", "PROJETS",
    ],
    problem: {
      label: "01 — LE COÛT DE LA FRAGMENTATION",
      titleA: "Huit à douze outils.",
      titleEm: "Zéro",
      titleB: "connexion entre eux.",
      lede: "La plupart des entreprises fonctionnent en patchwork : un logiciel de compta, un CRM, un outil RH, des feuilles Excel pour tout relier. Les données sont ressaisies à la main, les décisions s'appuient sur des chiffres périmés, et chaque abonnement s'additionne en silence.",
      items: [
        {
          title: "Les données vivent en silos",
          desc: "Le CRM détient une version du client, le grand livre une autre, le stock une troisième. Personne ne voit l'image complète.",
        },
        {
          title: "Tout est saisi deux fois",
          desc: "Le même devis devient une commande, puis une facture, puis une écriture — ressaisi à chaque fois par un humain.",
        },
        {
          title: "Les décisions s'appuient sur des chiffres périmés",
          desc: "Les rapports sont montés dans Excel en fin de mois. Quand ils sont prêts, ils décrivent déjà le mois passé.",
        },
        {
          title: "Les abonnements s'empilent",
          desc: "Huit à douze outils coûtent plus cher qu'une suite complète — avant même d'acheter les intégrations qui marchent à moitié.",
        },
      ],
      stats: [
        { value: "8–12", label: "outils remplacés par une seule plateforme" },
        { value: "40 %", label: "du temps opérationnel perdu en ressaisie" },
        { value: "5×", label: "moins cher que les suites d'entreprise héritées" },
        { value: "<24 h", label: "de l'achat à la première facture" },
      ],
    },
    chain: {
      label: "02 — CONNECTÉ PAR CONCEPTION",
      titleA: "Acceptez le devis.",
      titleEm: "Tout le reste",
      titleB: "suit.",
      lede: "Opseron est un modèle de données unique enveloppé d'un bus d'événements. Quand quelque chose se passe dans un module, tous les autres le savent déjà — pas de synchronisation, pas de middleware, pas de ressaisie.",
      steps: [
        {
          title: "Devis accepté",
          desc: "Une commande est créée, le stock est réservé, le pipeline commercial se met à jour tout seul.",
          auto: "AUTOMATIQUE",
        },
        {
          title: "Commande livrée",
          desc: "Une facture est générée avec les bonnes règles fiscales et le stock décrémente au même instant.",
          auto: "AUTOMATIQUE",
        },
        {
          title: "Facture payée",
          desc: "L'écriture comptable est passée, le rapprochement bancaire s'ouvre, la santé client se met à jour.",
          auto: "AUTOMATIQUE",
        },
        {
          title: "Contrat renouvelé",
          desc: "La facturation récurrente continue, le SLA support repart, l'équipe compte-clé est prévenue.",
          auto: "AUTOMATIQUE",
        },
      ],
      footer: "Aucune intégration à configurer. Aucun script à maintenir. La chaîne, c'est la plateforme.",
    },
    modules: {
      label: "03 — VINGT-QUATRE MODULES, UN SEUL MODÈLE DE DONNÉES",
      titleA: "Une plateforme, construite comme un",
      titleEm: "vrai",
      titleB: "système.",
      lede: "Chaque module partage les mêmes clients, produits, équipes et événements. C'est la différence entre une suite d'outils et un système d'exploitation pour votre entreprise.",
      cta: { label: "Voir toutes les fonctionnalités", href: "/features" },
    },
    dark: {
      label: "04 — LE TEMPS RÉEL PAR DÉFAUT",
      titleA: "Les réactions se font en",
      titleEm: "millisecondes,",
      titleB: "pas le lendemain.",
      lede: "Une entreprise moderne n'attend pas le batch de la nuit. Opseron est événementiel au cœur — chaque changement est visible instantanément par tous ceux qui en ont besoin.",
      cards: [
        {
          num: "01",
          title: "Assistant IA",
          desc: "Un assistant qui vit dans vos données. Il signale le client prêt à partir, le stock qui manquera dans trois semaines, l'opportunité qui ne se conclura pas.",
          bullets: ["Alertes prédictives dans tous les modules", "Rédige emails, propositions, résumés", "Compatible avec 5 fournisseurs d'IA"],
        },
        {
          num: "02",
          title: "Automatisation des processus",
          desc: "Des règles no-code qui gèrent vos relances : les factures impayées sont relancées, les stocks bas réapprovisionnés, les SLA dépassés escaladés — par le système, pas par une personne.",
          bullets: ["Builder visuel, zéro code", "Déclencheurs sur tout événement", "Historique d'exécution complet"],
        },
        {
          num: "03",
          title: "Cœur événementiel",
          desc: "Kafka et WebSockets sous le capot. Deux personnes qui modifient le même enregistrement sont détectées en direct ; chaque utilisateur voit les changements sans rafraîchir.",
          bullets: ["Notifications en temps réel", "Détection et résolution de conflits", "Audit d'événements pour chaque action"],
        },
      ],
    },
    why: {
      label: "05 — LES CHIFFRES",
      titleA: "Qualité d'entreprise.",
      titleEm: "Prix",
      titleB: "mid-market.",
      lede: "Les suites héritées facturent chaque module séparément. Opseron facture la plateforme. Voici la comparaison, par utilisateur et par mois.",
      table: {
        head: ["PLATEFORME", "PRIX / UTILISATEUR / MOIS", "SUITE COMPLÈTE", "MISE EN PRODUCTION"],
        rows: [
          { name: "Opseron", price: "Free", suite: "Oui", deploy: "< 24 h", highlight: true },
          { name: "Odoo Standard", price: "31 $", suite: "Partielle", deploy: "1 à 4 semaines" },
          { name: "HubSpot Sales Pro", price: "100 $", suite: "CRM uniquement", deploy: "Quelques jours" },
          { name: "Microsoft Dynamics", price: "110 $", suite: "Oui", deploy: "2 à 6 mois" },
          { name: "SAP S/4HANA Cloud", price: "150–180 $", suite: "Oui", deploy: "6 à 18 mois" },
          { name: "Salesforce Enterprise", price: "165 $", suite: "CRM uniquement", deploy: "2 à 6 mois" },
        ],
      },
      note: "Prix publics publiés, par utilisateur et par mois, pour des éditions mid-market comparables. Les résultats peuvent varier — généralement en notre faveur.",
    },
    blog: {
      label: "06 — LE JOURNAL",
      title: "Notes sur la gestion d'une entreprise.",
      viewAll: "Tous les articles",
    },
    cta: {
      kicker: "PRÊT QUAND VOUS L'ÊTES",
      titleA: "Faites tourner toute l'entreprise sur",
      titleEm: "un seul",
      titleB: "système.",
      sub: "Voyez-le sur vos propres données en 30 minutes. Mise en production en moins de 24 h.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Parler aux ventes", href: "/contact" },
    },
  },

  platform: {
    title: "Plateforme — données unifiées, cœur temps réel | Opseron",
    description:
      "Opseron est un modèle de données unique enveloppé d'un bus d'événements : une plateforme où CRM, ERP, MRP, RH et BI partagent clients, produits et événements en temps réel.",
    ogTitle: "Un modèle de données. Un cœur événementiel.",
    ogDesc:
      "Chaque module partage les mêmes clients, produits, équipes et événements — en temps réel.",
    hero: {
      kicker: "LA PLATEFORME",
      titleA: "Pas une suite d'outils.",
      titleEm: "Un système d'exploitation",
      titleB: "pour votre entreprise.",
      sub: "Opseron est un modèle de données unique enveloppé d'un bus d'événements. Quand quelque chose se passe dans un module, tous les autres le savent déjà.",
      ctas: [
        { label: "Réserver une démo", href: "/contact" },
        { label: "Voir les fonctionnalités", href: "/features" },
      ],
    },
    pillars: {
      label: "QUATRE PRINCIPES",
      title: "Conçue comme les opérations fonctionnent vraiment",
      lede: "Chaque décision d'architecture répond à une question : est-ce que ça supprime de la ressaisie, ou est-ce que ça en ajoute ?",
      items: [
        {
          title: "Un seul modèle de données",
          desc: "Clients, produits, équipes et documents sont définis une fois et partagés partout. Pas de doublons de référentiel, pas de rapprochement.",
        },
        {
          title: "Cœur événementiel",
          desc: "Un bus d'événements typés connecte tous les modules. Les actions s'enchaînent automatiquement — devis, commande, facture, écriture.",
        },
        {
          title: "Temps réel par défaut",
          desc: "Chaque changement circule vers ceux qui en ont besoin. La détection de conflit est immédiate. Les rapports décrivent le présent, pas le mois dernier.",
        },
        {
          title: "Ouverte partout",
          desc: "Une API REST complète, des webhooks et un système de plugins. Vos données sont à vous — exportez tout, intégrez n'importe quoi.",
        },
      ],
    },
    arch: {
      label: "COMMENT TOUT S'ASSEMBLE",
      titleA: "Quatre couches,",
      titleEm: "une seule",
      titleB: "source de vérité.",
      lede: "De votre navigateur à la base de données, chaque couche est conçue pour que les données soient écrites une fois et fiables partout.",
      layers: [
        {
          title: "Applications",
          desc: "Vingt-quatre modules — CRM, finance, MRP, RH, projets, support et plus — sur une interface commune et un même modèle de permissions.",
        },
        {
          title: "Services",
          desc: "Des services modulaires derrière une API publique unique. Chaque domaine possède ses données ; chaque appel est authentifié et audité.",
        },
        {
          title: "Données & événements",
          desc: "Un schéma relationnel unique avec un bus d'événements entre les domaines. Les flux Kafka alimentent notifications, analytics et automatisations.",
        },
        {
          title: "Infrastructure",
          desc: "Sur votre cloud ou le nôtre, dans la région de votre choix. Sauvegardes, supervision et mises à jour de sécurité sont gérées par la plateforme.",
        },
      ],
    },
    realtime: {
      label: "LE BUS D'ÉVÉNEMENTS",
      title: "Tout est connecté à tout",
      lede: "Un devis est accepté, une commande est créée. Elle est expédiée, une facture part. Elle est payée, une écriture est passée. Pas de scripts, pas de batch, pas de transfert manuel.",
      bullets: [
        "Devis accepté → commande + réservation de stock",
        "Commande livrée → facture + décrément de stock",
        "Facture payée → écriture + rapprochement",
        "Salarié embauché → dossier RH + éligibilité paie",
        "SLA dépassé → escalade + notification",
      ],
    },
    modules: {
      label: "LES MODULES",
      title: "Vingt-quatre modules. Un seul système.",
      lede: "Chacun est profond en soi. Ensemble, ils font la différence entre un logiciel et un système d'exploitation.",
      cta: { label: "Voir toutes les fonctionnalités", href: "/features" },
    },
    global: {
      label: "PENSÉ POUR TOUT LE MONDE",
      title: "Votre entreprise, dans votre langue",
      lede: "Opseron est livré avec six langues d'interface, un support RTL complet, le multi-devises et le multi-entités — une plateforme peut faire tourner un groupe sur trois continents.",
      items: [
        {
          title: "Six langues, RTL complet",
          desc: "English, Français, Deutsch, Español, 中文 et العربية — y compris une interface arabe entièrement en droite-à-gauche.",
        },
        {
          title: "Multi-entités & multi-succursales",
          desc: "Plusieurs entités sur une seule instance, données strictement isolées, reporting consolidé et permissions par succursale.",
        },
        {
          title: "Multi-devises",
          desc: "Des transactions dans n'importe quelle devise, des taux configurables, des valeurs par défaut par entité et une consolidation en temps réel.",
        },
        {
          title: "Résidence des données à votre choix",
          desc: "Hébergement dans la région exigée par votre conformité. Vos données sont à vous — exportez-les à tout moment, en formats ouverts.",
        },
      ],
    },
    cta: {
      kicker: "VOYEZ-LA RÉAGIR",
      titleA: "Regardez la chaîne",
      titleEm: "réagir",
      titleB: "en direct.",
      sub: "Une démo de 30 minutes, sur vos scénarios, à votre rythme.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Comparer les tarifs", href: "/pricing" },
    },
  },

  features: {
    title: "Fonctionnalités — tous les modules de la plateforme Opseron",
    description:
      "CRM, devis et CPQ, finance, RH et paie, achats et stocks, fabrication (MRP), projets, support, IA et automatisation — le tout sur une seule plateforme.",
    ogTitle: "Vingt-quatre modules, une plateforme.",
    ogDesc: "Du premier prospect au grand livre final — toutes les opérations dans un seul système.",
    hero: {
      kicker: "LES FONCTIONNALITÉS",
      titleA: "Profond dans chaque domaine.",
      titleEm: "Réunis",
      titleB: "dans un seul système.",
      sub: "Chaque module est sérieux en soi. Ensemble, ils partagent un modèle de données — c'est ce qui fait tourner toute l'entreprise comme un seul organisme.",
      ctas: [
        { label: "Réserver une démo", href: "/contact" },
        { label: "Voir la plateforme", href: "/platform" },
      ],
    },
    groups: [
      {
        id: "crm-sales",
        num: "01",
        title: "CRM & Ventes",
        desc: "Du premier contact au contrat signé — avec le contexte qui fait gagner les deals.",
        items: [
          "Capture de prospects de toute source : web, téléphone, email, événement, réseaux",
          "Pipeline avec étapes, propriétaires et prévisions pondérées par probabilité",
          "Scoring comportemental qui vous dit qui appeler aujourd'hui",
          "Territoires et équipes avec accès par rôle",
          "Scores de santé client avec signaux de départ",
          "Recommandations IA de la prochaine action sur chaque affaire",
        ],
      },
      {
        id: "cpq-quotations",
        num: "02",
        title: "Devis & CPQ",
        desc: "Des devis professionnels en quelques minutes, approuvés et signés sans quitter la plateforme.",
        items: [
          "Builder de devis avec règles de prix, remises et marges",
          "Circuits d'approbation avec seuils configurables",
          "Signature électronique et suivi des lectures (qui, quand, depuis où)",
          "Règles CPQ : inclusions, exclusions, recommandations",
          "Analytique gagné/perdu : cycle, taux de conversion",
          "Historique versionné de chaque révision",
        ],
      },
      {
        id: "finance",
        num: "03",
        title: "Finance & Comptabilité",
        desc: "Un grand livre complet, synchronisé automatiquement avec le reste de l'entreprise.",
        items: [
          "Plan comptable complet avec écritures",
          "Facturation clients et suivi des paiements",
          "Factures fournisseurs et règlements",
          "Rapprochement bancaire automatique",
          "Immobilisations avec amortissement automatique",
          "Budgets annuels avec suivi d'écart en temps réel",
          "Notes de frais avec circuit d'approbation",
          "Multi-devises avec taux configurables",
          "Écritures récurrentes et centres de coût/profit",
        ],
      },
      {
        id: "hr-payroll",
        num: "04",
        title: "RH & Paie",
        desc: "De la lettre d'embauche au bulletin de paie — un dossier employé, zéro doublon.",
        items: [
          "Dossier employé complet : contrat, poste, manager, historique",
          "Congés avec soldes et règles d'acquisition",
          "Suivi des temps et des présences",
          "Paie avec cotisations et retenues légales",
          "Bulletins de paie et portail salarié",
          "Recrutement : offres, candidatures, pipeline d'entretiens",
          "Évaluations de performance et objectifs individuels",
        ],
      },
      {
        id: "procurement-inventory",
        num: "05",
        title: "Achats & Stocks",
        desc: "Achetez bien, stockez intelligemment, tracez tout.",
        items: [
          "Demandes d'achat avec circuit d'approbation",
          "Appels d'offres multi-fournisseurs avec comparaison",
          "Bons de commande avec suivi des livraisons partielles",
          "Stocks multi-entrepôts avec emplacements précis",
          "Traçabilité par lot et numéro de série",
          "Coût réel des stocks en FIFO",
          "Prévisions de demande qui signalent les ruptures avant qu'elles n'arrivent",
          "Évaluation fournisseurs : qualité, délais, prix",
        ],
      },
      {
        id: "mrp-manufacturing",
        num: "06",
        title: "Fabrication (MRP)",
        desc: "Planifiez, produisez et contrôlez la qualité — de la nomenclature au produit fini.",
        items: [
          "Nomenclatures avec rebut, rendement et substituts",
          "Ordres de fabrication avec cycle de vie complet et historique",
          "Planification de capacité par poste et calendrier",
          "Besoins matières calculés depuis les commandes clients",
          "Contrôle qualité : plans d'inspection, NCR, CAPA",
          "Coûts de production : matières, main-d'œuvre, charges",
          "Décrément de stock et réception des produits finis à la clôture",
        ],
      },
      {
        id: "projects-services",
        num: "07",
        title: "Projets & Services",
        desc: "Livrez dans les délais, dans le budget — et connaissez votre vraie marge.",
        items: [
          "Projets avec jalons, tâches et dépendances",
          "Suivi du temps par membre et par tâche",
          "Budgets avec coûts réels vs prévus",
          "Rentabilité par projet, client ou ligne de service",
          "Conversion automatique des opportunités gagnées en projets",
          "Planification des ressources sur le portefeuille",
        ],
      },
      {
        id: "support-knowledge",
        num: "08",
        title: "Support & Connaissances",
        desc: "Résolvez vite, escaladez automatiquement, laissez les clients s'aider eux-mêmes.",
        items: [
          "Tickets avec priorités et suivi des SLA",
          "Escalade automatique avec détection de dépassement",
          "Portail client : soumettre et suivre sans compte",
          "Base de connaissances interne et externe avec recherche intelligente",
          "Articles suggérés pour résoudre plus vite",
          "Analytique SLA et délais de première réponse",
        ],
      },
      {
        id: "marketing",
        num: "09",
        title: "Marketing",
        desc: "Des campagnes qui alimentent le pipeline — mesurées, pas devinées.",
        items: [
          "Campagnes email avec suivi ouvertures, clics, désabonnements",
          "Tests A/B qui choisissent le meilleur message pour vous",
          "Scoring automatique des prospects par comportement et profil",
          "Séquences d'automatisation : le bon email au bon jour",
          "Listes de suppression pour la conformité",
          "Reporting d'attribution multi-touch",
        ],
      },
      {
        id: "ai-automation",
        num: "10",
        title: "IA & Automatisation",
        desc: "La plateforme gère le suivi, votre équipe garde le jugement.",
        items: [
          "Assistant IA dans tous les modules, 5 fournisseurs au choix",
          "Alertes proactives : risque de départ, ruptures, deals improbables",
          "Builder no-code de workflows avec déclencheurs sur tout événement",
          "Historique complet de chaque automatisation",
          "Rédaction d'emails, de propositions et de résumés",
          "Détection d'anomalies et explications en langage clair",
        ],
      },
      {
        id: "compliance-security",
        num: "11",
        title: "Conformité & Sécurité",
        desc: "La protection des données par conception, l'audit par défaut.",
        items: [
          "Accès par rôles sur chaque module et chaque enregistrement",
          "Isolation par ligne selon l'entité et la succursale",
          "Journaux d'audit immuables et infalsifiables",
          "Protection des données CNDP Loi 09-08 et RGPD",
          "Chiffrement en transit et au repos",
          "Exportez vos données à tout moment, en formats ouverts",
        ],
      },
      {
        id: "analytics-reports",
        num: "12",
        title: "Analytics & BI",
        desc: "Des tableaux de bord qui décrivent le présent — inter-modules par défaut.",
        items: [
          "Tableaux de bord temps réel par département",
          "Rentabilité inter-modules : ventes + projets + support + coûts",
          "Bibliothèque de KPIs ventes, finance, production, support",
          "Exports PDF et Excel sur chaque rapport",
          "Tableaux de bord personnalisés par rôle",
          "Widgets composables par espace de travail",
        ],
      },
    ],
    cta: {
      kicker: "VOYEZ-LE SUR VOS DONNÉES",
      titleA: "Chaque fonctionnalité est meilleure",
      titleEm: "ensemble",
      titleB: "qu'isolée.",
      sub: "Voyez les modules travailler comme un seul système en 30 minutes.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Comparer les tarifs", href: "/pricing" },
    },
  },

  pricing: {
    title: "Tarifs — suite complète, une plateforme | Opseron",
    description:
      "ERP, CRM, MRP et RH de niveau entreprise. Pas de vente par module. Opérationnel en moins de 24 h.",
    ogTitle: "Niveau entreprise. Une plateforme.",
    ogDesc: "Suite complète. Pas de vente par module.",
    hero: {
      kicker: "TARIFS",
      titleA: "Une plateforme,",
      titleEm: "un prix",
      titleB: "honnête.",
      sub: "Pas de grille par module. Pas d'option en plus à payer. Vous payez par utilisateur, et vous avez la plateforme.",
      ctas: [
        { label: "Réserver une démo", href: "/contact" },
        { label: "Parler aux ventes", href: "/contact" },
      ],
      note: "Prix en dollars US, par utilisateur et par mois. Facturation annuelle. Onboarding offert.",
    },
    tiers: [
      {
        name: "Essentials",
        price: "Free",
        unit: "par utilisateur / mois",
        tagline: "Pour les équipes qui veulent finance, stocks et RH au même endroit.",
        features: [
          "Finance & comptabilité",
          "Stocks & achats",
          "Dossiers RH & congés",
          "Tableaux de bord & rapports",
          "Support par email",
        ],
        cta: { label: "Réserver une démo", href: "/contact", variant: "ghost" },
      },
      {
        name: "Growth",
        price: "Free",
        unit: "par utilisateur / mois",
        tagline: "La suite complète. Tous les modules, un seul système. Le choix par défaut.",
        features: [
          "Tout Essentials",
          "CRM, devis & marketing",
          "Fabrication (MRP) & projets",
          "Service desk & base de connaissances",
          "Assistant IA & automatisation",
          "API, webhooks & intégrations",
          "Support prioritaire",
        ],
        cta: { label: "Réserver une démo", href: "/contact" },
        featured: true,
      },
      {
        name: "Enterprise",
        price: "Sur mesure",
        unit: "contrat annuel",
        tagline: "Pour les groupes et les secteurs réglementés aux exigences spécifiques.",
        features: [
          "Tout Growth",
          "Consolidation multi-entités",
          "Résidence des données dans votre région",
          "Intégrations & plugins sur mesure",
          "Support dédié & SLA",
          "Options de déploiement sur site",
        ],
        cta: { label: "Parler aux ventes", href: "/contact", variant: "ghost" },
      },
    ],
    compare: {
      label: "LA COMPARAISON",
      title: "Ce que vous payez vraiment",
      lede: "Prix publics publiés pour des éditions mid-market comparables, par utilisateur et par mois.",
      head: ["PLATEFORME", "PRIX / UTILISATEUR / MOIS", "SUITE COMPLÈTE", "MISE EN PRODUCTION", "IA NATIVE"],
      rows: [
        ["Opseron", "Free", "Oui", "< 24 h", "Oui"],
        ["Odoo Standard", "31 $", "Partielle", "1 à 4 semaines", "Non"],
        ["HubSpot Sales Pro", "100 $", "CRM uniquement", "Quelques jours", "Partielle"],
        ["Microsoft Dynamics", "110 $", "Oui", "2 à 6 mois", "Partielle"],
        ["SAP S/4HANA Cloud", "150–180 $", "Oui", "6 à 18 mois", "Partielle"],
        ["Salesforce Enterprise", "165 $", "CRM uniquement", "2 à 6 mois", "Partielle"],
      ],
    },
    questions: {
      label: "QUESTIONS FRÉQUENTES",
      title: "Posées avant chaque contrat",
      items: [
        {
          q: "Y a-t-il un essai gratuit ?",
          a: "Oui. Réservez une démo et nous installons un bac à sable sur vos scénarios le jour même. La durée vous appartient ; la plupart des équipes valident en deux semaines.",
        },
        {
          q: "Quelle est la vraie durée de déploiement ?",
          a: "Les déploiements standards sont en production en moins de 24 h — import de données, utilisateurs, permissions et formation inclus. Les migrations complexes prennent plus de temps et sont planifiées avec vous.",
        },
        {
          q: "Pouvons-nous migrer nos données existantes ?",
          a: "Oui. Nous importons depuis Excel, CSV et formats courants, et fournissons des outils de mapping pour les données issues d'autres ERP et CRM.",
        },
        {
          q: "Où sont hébergées nos données ?",
          a: "Là où votre conformité l'exige. Nous opérons dans plusieurs régions et proposons la résidence au choix du client, ainsi que des options sur site au niveau Enterprise.",
        },
        {
          q: "Payons-nous un supplément par module ?",
          a: "Non. Chaque offre inclut toute la plateforme. Nous facturons par utilisateur, pas par fonctionnalité — grandir ne devrait jamais signifier renégocier votre contrat.",
        },
      ],
    },
    cta: {
      kicker: "ZÉRO ENGAGEMENT",
      titleA: "Commencez par une",
      titleEm: "démo,",
      titleB: "restez pour le système.",
      sub: "30 minutes, vos scénarios, sans pression commerciale. En production en moins de 24 h si vous aimez.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Questions fréquentes", href: "/pricing#questions" },
    },
  },

  solutions: {
    manufacturing: {
      title: "ERP & MRP pour l'industrie | Opseron",
      description:
        "Nomenclatures, ordres de fabrication, capacité, qualité et traçabilité — une plateforme de fabrication qui gère aussi finance, RH et ventes. En production en moins de 24 h.",
      ogTitle: "L'industrie tourne sur un seul système.",
      ogDesc: "MRP, qualité, finance et ventes — enfin réunis.",
      hero: {
        kicker: "SOLUTION — INDUSTRIE",
        titleA: "De la nomenclature au",
        titleEm: "produit fini,",
        titleB: "un seul système.",
        sub: "Planifiez les matières depuis les commandes clients, ordonnancez la capacité, suivez les ordres de fabrication, contrôlez la qualité — et laissez la même plateforme facturer, payer et reporter.",
        ctas: [
          { label: "Réserver une démo", href: "/contact" },
          { label: "Voir les fonctionnalités", href: "/features#mrp-manufacturing" },
        ],
      },
      challenges: {
        label: "LA DOULEUR",
        title: "Là où l'industrie casse d'habitude",
        lede: "La production vit dans un tableur, le coût dans la compta, les ventes dans un CRM. Le résultat est le même partout.",
        items: [
          {
            title: "Les ruptures matières arrivent par surprise",
            desc: "Personne ne relie les commandes clients au stock réel, alors l'achat se fait en réaction.",
          },
          {
            title: "La capacité est une approximation",
            desc: "Les postes de charge sont planifiés en réunions et sur tableaux blancs, pas contre la charge réelle.",
          },
          {
            title: "Les coûts se découvrent après le mois",
            desc: "Quand la compta clôt, l'image de marge est déjà fausse.",
          },
          {
            title: "La qualité est de la paperasse",
            desc: "Les non-conformités vivent dans les emails et les actions correctives disparaissent.",
          },
        ],
      },
      how: {
        label: "COMMENT OPSERON AIDE",
        title: "La chaîne de la commande au coût",
        lede: "Quand une commande client est confirmée, le plan matières, les ordres de fabrication et les coûts réagissent — automatiquement.",
        items: [
          {
            module: "MRP",
            points: [
              "Besoins matières calculés sur les vraies commandes clients",
              "Planification de capacité par poste, calendrier compris",
              "Ordres de fabrication avec cycle de vie et historique",
              "Coûts de production : matières, main-d'œuvre, charges",
            ],
          },
          {
            module: "Qualité",
            points: [
              "Plans d'inspection aux étapes de gamme",
              "NCR et CAPA avec workflows de statut",
              "Indicateurs qualité et Pareto des défauts",
              "Traçabilité par lot et numéro de série",
            ],
          },
          {
            module: "Finance",
            points: [
              "Coût des stocks (FIFO) synchronisé avec les mouvements",
              "La réception des produits finis crédite le stock automatiquement",
              "Factures fournisseurs rapprochées des bons de commande",
              "Marge produit réelle, coût contre ventes",
            ],
          },
          {
            module: "Ventes & CRM",
            points: [
              "Saisie de commande avec contrôle stock et engagement",
              "Dates promises informées par la capacité",
              "Des devis qui deviennent des commandes sans ressaisie",
            ],
          },
        ],
      },
      outcomes: {
        label: "CE QUI CHANGE",
        title: "Le mois après la mise en production",
        items: [
          "Les alertes de rupture arrivent des semaines avant la pénurie",
          "Les postes sont planifiés contre la charge réelle",
          "Coût et marge produit visibles à tout moment",
          "Chaque non-conformité est suivie jusqu'à une action corrective",
          "La finance clôt avec les données de production déjà intégrées",
        ],
      },
      stats: [
        { value: "<24 h", label: "pour un MRP + ERP opérationnel" },
        { value: "0", label: "tableur dans la boucle de production" },
        { value: "5×", label: "moins cher que les suites héritées" },
      ],
      other: {
        label: "SOLUTIONS CONNEXES",
        title: "Aussi pour vous",
        items: [
          {
            title: "Distribution & négoce",
            desc: "Stocks multi-entrepôts, lots et commandes qui deviennent des factures.",
            cta: { label: "Explorer la distribution", href: "/solutions/distribution" },
          },
          {
            title: "Services professionnels",
            desc: "Projets, temps et rentabilité pour les ESN et cabinets.",
            cta: { label: "Explorer les services", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "L'ATELIER RENCONTRE LE GRAND LIVRE",
        titleA: "Faites tourner l'usine et",
        titleEm: "les livres",
        titleB: "sur un seul système.",
        sub: "Voyez la chaîne MRP en direct en 30 minutes.",
        primary: { label: "Réserver une démo", href: "/contact" },
        secondary: { label: "Voir les tarifs", href: "/pricing" },
      },
    },

    distribution: {
      title: "ERP distribution — négoce & multi-entrepôts | Opseron",
      description:
        "Stocks multi-entrepôts, bons de commande, lots et traçabilité, plus facturation et suivi client — une plateforme pour les grossistes. En production en moins de 24 h.",
      ogTitle: "La distribution sans le scotch.",
      ogDesc: "Entrepôts, commandes et factures — un seul système.",
      hero: {
        kicker: "SOLUTION — DISTRIBUTION & NÉGOCE",
        titleA: "Plusieurs entrepôts.",
        titleEm: "Une seule",
        titleB: "source de vérité.",
        sub: "Demandes, appels d'offres, bons de commande, stock multi-entrepôts, traçabilité par lot — et une facturation qui suit la commande automatiquement.",
        ctas: [
          { label: "Réserver une démo", href: "/contact" },
          { label: "Voir les fonctionnalités", href: "/features#procurement-inventory" },
        ],
      },
      challenges: {
        label: "LA DOULEUR",
        title: "Là où la distribution casse d'habitude",
        lede: "Le stock dans un système, les commandes dans un autre, et la compta ailleurs encore.",
        items: [
          {
            title: "Les entrepôts ne se voient pas",
            desc: "La précision du stock dépend de celui qui a mis à jour le tableur en dernier.",
          },
          {
            title: "Commandes et factures sont saisies deux fois",
            desc: "Chaque commande devient une facture à la main — avec les erreurs que ça implique.",
          },
          {
            title: "La traçabilité est une piste papier",
            desc: "Retrouver un lot ou un numéro de série prend des heures.",
          },
          {
            title: "L'achat est réactif",
            desc: "Les seuils de réappro sont des impressions, pas des signaux.",
          },
        ],
      },
      how: {
        label: "COMMENT OPSERON AIDE",
        title: "Acheter, stocker, vendre, facturer — en une boucle",
        lede: "Chaque mouvement met à jour le stock, le coût et le grand livre dans la même transaction.",
        items: [
          {
            module: "Achats & Stocks",
            points: [
              "Stock multi-entrepôts avec emplacements précis",
              "Traçabilité par lot et numéro de série",
              "Seuils de réappro et alertes de rupture automatiques",
              "Appels d'offres avec comparaison automatisée",
            ],
          },
          {
            module: "Commerce",
            points: [
              "Commandes avec suivi des livraisons partielles",
              "Commande → facture sans ressaisie",
              "Retours traités proprement",
              "Grilles de prix et remises par volume et par client",
            ],
          },
          {
            module: "Finance",
            points: [
              "Facturation clients avec suivi des paiements",
              "Factures fournisseurs rapprochées des bons de commande",
              "Coût FIFO qui ne dérive jamais du grand livre",
              "Relances automatiques des impayés",
            ],
          },
          {
            module: "Ventes & CRM",
            points: [
              "Historique client avec scores de santé",
              "Devis convertis en commandes en un clic",
              "Pipelines par territoire et par équipe",
            ],
          },
        ],
      },
      outcomes: {
        label: "CE QUI CHANGE",
        title: "Le mois après la mise en production",
        items: [
          "La précision du stock ne dépend plus de la mémoire",
          "Les factures apparaissent quand les commandes partent — automatiquement",
          "Un numéro de lot se retrouve en secondes, pas en heures",
          "Les alertes de stock bas déclenchent des projets d'achat",
          "Les comptes clients se relancent tout seuls",
        ],
      },
      stats: [
        { value: "0", label: "ressaisie entre commande et facture" },
        { value: "<24 h", label: "pour un ERP distribution opérationnel" },
        { value: "5×", label: "moins cher que les suites héritées" },
      ],
      other: {
        label: "SOLUTIONS CONNEXES",
        title: "Aussi pour vous",
        items: [
          {
            title: "Industrie",
            desc: "Nomenclatures, ordres et capacité pour les producteurs-distributeurs.",
            cta: { label: "Explorer l'industrie", href: "/solutions/manufacturing" },
          },
          {
            title: "Retail & e-commerce",
            desc: "Points de vente et canaux en ligne sur le même stock.",
            cta: { label: "Explorer le retail", href: "/solutions/retail" },
          },
        ],
      },
      cta: {
        kicker: "UNE BOUCLE, DE BOUT EN BOUT",
        titleA: "Achetez, stockez, vendez et",
        titleEm: "facturez",
        titleB: "en une boucle.",
        sub: "Voyez-le sur votre catalogue produits en 30 minutes.",
        primary: { label: "Réserver une démo", href: "/contact" },
        secondary: { label: "Voir les tarifs", href: "/pricing" },
      },
    },

    services: {
      title: "ERP pour les services professionnels | Opseron",
      description:
        "Projets, suivi du temps, budgets et rentabilité — avec CRM, facturation et RH autour. Une plateforme pour cabinets, agences et ESN.",
      ogTitle: "Les services vivent de projets — et de marges.",
      ogDesc: "Projets, temps, budgets et facturation dans un seul système.",
      hero: {
        kicker: "SOLUTION — SERVICES PROFESSIONNELS",
        titleA: "Chaque heure,",
        titleEm: "chaque marge,",
        titleB: "comptabilisée.",
        sub: "Projets avec jalons et budgets, suivi du temps qui alimente la facturation, rentabilité par client et par mission.",
        ctas: [
          { label: "Réserver une démo", href: "/contact" },
          { label: "Voir les fonctionnalités", href: "/features#projects-services" },
        ],
      },
      challenges: {
        label: "LA DOULEUR",
        title: "Là où les services cassent d'habitude",
        lede: "Le travail se fait dans un outil, la facturation dans un autre, et personne ne connaît la vraie marge avant la revue annuelle.",
        items: [
          {
            title: "Le temps est collecté, pas capturé",
            desc: "Les feuilles de temps arrivent en retard et sont corrigées de mémoire.",
          },
          {
            title: "La facturation est une course mensuelle",
            desc: "Les factures sont montées à partir de notes et de fils d'emails.",
          },
          {
            title: "Les marges sont un mystère",
            desc: "Coûts, temps et revenus vivent à trois endroits différents.",
          },
          {
            title: "Talent et pipeline ne se parlent pas",
            desc: "Les plans de recrutement ignorent la prévision de livraison.",
          },
        ],
      },
      how: {
        label: "COMMENT OPSERON AIDE",
        title: "De l'opportunité à la marge — connecté",
        lede: "Une opportunité gagnée devient un projet. Le temps suivi devient une facture. Coûts et revenus se rejoignent en un seul chiffre de marge.",
        items: [
          {
            module: "Projets",
            points: [
              "Jalons, tâches et dépendances",
              "Suivi du temps par tâche, membre et projet",
              "Budgets avec réel vs prévu",
              "Conversion automatique des deals gagnés en projets",
            ],
          },
          {
            module: "Finance",
            points: [
              "Facturation pilotée par les feuilles de temps",
              "Approbation et remboursement des notes de frais",
              "Rentabilité par projet, client et ligne de service",
              "Multi-devises pour les missions internationales",
            ],
          },
          {
            module: "RH",
            points: [
              "Visibilité du taux d'occupation par consultant",
              "Congés planifiés contre les projets",
              "Performance et objectifs liés à la livraison",
            ],
          },
          {
            module: "CRM & CPQ",
            points: [
              "Pipeline d'opportunités avec prévisions",
              "Devis avec tarification à l'effort et au taux",
              "Suivi des renouvellements de contrats de service",
            ],
          },
        ],
      },
      outcomes: {
        label: "CE QUI CHANGE",
        title: "Le trimestre après la mise en production",
        items: [
          "Les factures partent la même semaine que la saisie du temps",
          "La marge est visible par mission, chaque jour",
          "Le taux d'occupation pilote les décisions d'effectif",
          "Les contrats se renouvellent à l'heure, suivis automatiquement",
          "La finance clôt en quelques jours, pas en semaines",
        ],
      },
      stats: [
        { value: "1", label: "système pour projets, temps et facturation" },
        { value: "0", label: "course mensuelle aux factures" },
        { value: "5×", label: "moins cher que les suites héritées" },
      ],
      other: {
        label: "SOLUTIONS CONNEXES",
        title: "Aussi pour vous",
        items: [
          {
            title: "Retail & e-commerce",
            desc: "Ventes directes et en ligne sur la même plateforme.",
            cta: { label: "Explorer le retail", href: "/solutions/retail" },
          },
          {
            title: "Distribution & négoce",
            desc: "Flux de commandes et de stocks qui alimentent le grand livre.",
            cta: { label: "Explorer la distribution", href: "/solutions/distribution" },
          },
        ],
      },
      cta: {
        kicker: "DES HEURES ENTRÉES, UNE MARGE SORTIE",
        titleA: "Suivez les heures.",
        titleEm: "Connaissez",
        titleB: "la marge.",
        sub: "Voyez la chaîne de services en direct en 30 minutes.",
        primary: { label: "Réserver une démo", href: "/contact" },
        secondary: { label: "Voir les tarifs", href: "/pricing" },
      },
    },

    retail: {
      title: "ERP retail & e-commerce — un stock, tous les canaux | Opseron",
      description:
        "POS, commandes en ligne, stocks et facturation sur une plateforme. Réconciliez les canaux, prévoyez la demande et servez vos clients sans ressaisie.",
      ogTitle: "Tous les canaux. Un seul stock.",
      ogDesc: "Retail et e-commerce sur un seul système.",
      hero: {
        kicker: "SOLUTION — RETAIL & E-COMMERCE",
        titleA: "Tous les canaux.",
        titleEm: "Un seul",
        titleB: "stock.",
        sub: "Magasin, en ligne, gros — un inventaire, un grand livre, une fiche client. Vendez partout sans rien ressaisir.",
        ctas: [
          { label: "Réserver une démo", href: "/contact" },
          { label: "Voir les fonctionnalités", href: "/features#crm-sales" },
        ],
      },
      challenges: {
        label: "LA DOULEUR",
        title: "Là où le retail casse d'habitude",
        lede: "Les canaux se multiplient plus vite que les outils censés les gérer.",
        items: [
          {
            title: "Les canaux ne partagent pas le stock",
            desc: "Vendre en ligne ce qui est déjà vendu en magasin, c'est le quotidien.",
          },
          {
            title: "Le rapprochement est manuel",
            desc: "Les paiements de quatre canaux sont rapprochés à la main.",
          },
          {
            title: "Les clients sont fragmentés",
            desc: "Le même acheteur existe dans trois systèmes avec trois historiques.",
          },
          {
            title: "La demande est une supposition",
            desc: "On réapprovisionne quand l'étagère est déjà vide.",
          },
        ],
      },
      how: {
        label: "COMMENT OPSERON AIDE",
        title: "Un inventaire, tous les canaux",
        lede: "Chaque vente décrémente le même stock, alimente le même grand livre et met à jour la même fiche client — où qu'elle ait eu lieu.",
        items: [
          {
            module: "Commerce",
            points: [
              "Commandes de tous les canaux dans une file unique",
              "Automatisation commande → facture",
              "Retours traités contre la commande d'origine",
              "Grilles de prix par canal et par client",
            ],
          },
          {
            module: "Stocks",
            points: [
              "Stock temps réel entre magasins et entrepôts",
              "Transferts entre sites",
              "Prévisions de demande par SKU",
              "Inventaires tournants qui détectent tôt les écarts",
            ],
          },
          {
            module: "CRM & Marketing",
            points: [
              "Une fiche client par acheteur",
              "Scoring comportemental et segments",
              "Campagnes avec attribution",
              "Historique client compatible programmes de fidélité",
            ],
          },
          {
            module: "Finance",
            points: [
              "Reporting de revenus par canal",
              "Rapprochement des paiements par canal",
              "Factures fournisseurs rapprochées des bons de commande",
              "Multi-devises pour les ventes transfrontalières",
            ],
          },
        ],
      },
      outcomes: {
        label: "CE QUI CHANGE",
        title: "Le mois après la mise en production",
        items: [
          "La survente s'arrête — le stock est partagé par conception",
          "Le temps de rapprochement chute d'un ordre de grandeur",
          "L'historique d'un acheteur est un dossier, pas trois",
          "Les réappro suivent des prévisions",
          "La clôture mensuelle intègre tous les canaux",
        ],
      },
      stats: [
        { value: "1×", label: "stock compté une fois, partout" },
        { value: "<24 h", label: "pour un ERP retail opérationnel" },
        { value: "5×", label: "moins cher que les suites héritées" },
      ],
      other: {
        label: "SOLUTIONS CONNEXES",
        title: "Aussi pour vous",
        items: [
          {
            title: "Distribution & négoce",
            desc: "Le flux multi-entrepôts de l'arrière-boutique.",
            cta: { label: "Explorer la distribution", href: "/solutions/distribution" },
          },
          {
            title: "Services professionnels",
            desc: "Projets et facturation pour les retailers à services.",
            cta: { label: "Explorer les services", href: "/solutions/services" },
          },
        ],
      },
      cta: {
        kicker: "VENDEZ PARTOUT, COMPTEZ UNE FOIS",
        titleA: "Un stock.",
        titleEm: "Tous les",
        titleB: "canaux.",
        sub: "Voyez la chaîne retail en direct en 30 minutes.",
        primary: { label: "Réserver une démo", href: "/contact" },
        secondary: { label: "Voir les tarifs", href: "/pricing" },
      },
    },
  },

  security: {
    title: "Sécurité & conformité — CNDP, prêt pour le RGPD | Opseron",
    description:
      "Chiffrement, accès par rôles, isolation par ligne et journaux d'audit immuables. CNDP Loi 09-08 et RGPD par conception. Résidence des données au choix.",
    ogTitle: "La confiance est une fonctionnalité, pas une option.",
    ogDesc: "Chiffrement, isolation, audit immuable. Intégrés.",
    hero: {
      kicker: "SÉCURITÉ & CONFORMITÉ",
      titleA: "La confiance se",
      titleEm: "conçoit,",
      titleB: "elle ne se promet pas.",
      sub: "Accès par rôles, isolation par ligne, journaux d'audit immuables et chiffrement — au cœur de la plateforme, pas ajoutés après.",
      ctas: [
        { label: "Réserver une démo", href: "/contact" },
        { label: "Lire la doc plateforme", href: "/platform" },
      ],
    },
    pillars: {
      label: "LES PILIERS",
      title: "La sécurité comme architecture",
      lede: "Chaque chemin de données passe par les mêmes contrôles — il n'existe pas de porte dérobée qu'un module pourrait contourner.",
      items: [
        {
          title: "Contrôle des accès",
          desc: "Permissions par rôles au niveau module et enregistrement, avec isolation par ligne pour chaque entité et succursale.",
          bullets: ["RBAC sur chaque route", "Isolation par ligne entité/succursale", "Moindre privilège par défaut"],
        },
        {
          title: "Audit immuable",
          desc: "Chaque action sensible est enregistrée dans un journal infalsifiable, ancré en chaîne.",
          bullets: ["Racines d'audit chaînées (Merkle)", "Ni suppression, ni édition silencieuse", "Historique complet par enregistrement"],
        },
        {
          title: "Chiffrement",
          desc: "Les données sont chiffrées en transit et au repos, avec gestion des clés assurée par la plateforme.",
          bullets: ["TLS en transit", "Chiffrement au repos", "Gestion sécurisée des secrets"],
        },
        {
          title: "Protection des données",
          desc: "Traitements conformes CNDP Loi 09-08 et prêts pour le RGPD, avec droits des personnes supportés par conception.",
          bullets: ["Support CNDP Loi 09-08", "Workflows prêts RGPD", "Gestion des consentements et suppressions"],
        },
        {
          title: "Résidence des données",
          desc: "Choisissez la région où vivent vos données. Exportez à tout moment en formats ouverts.",
          bullets: ["Régions au choix du client", "Exports en formats ouverts", "Options sur site au niveau Enterprise"],
        },
        {
          title: "Sécurité opérationnelle",
          desc: "Sauvegardes, supervision et mises à jour de sécurité font partie de la plateforme, pas de vos soucis.",
          bullets: ["Sauvegardes automatisées", "Supervision de la disponibilité", "Corrections de sécurité et dépendances"],
        },
      ],
    },
    ops: {
      label: "OPÉRATIONS",
      title: "Ce qui la fait tourner",
      lede: "La même discipline d'ingénierie qui rend la plateforme rapide est celle qui la rend sûre.",
      items: [
        {
          title: "Sauvegarde & récupération",
          desc: "Sauvegardes automatisées avec procédures de restauration testées et restauration à un instant donné.",
        },
        {
          title: "Supervision & alertes",
          desc: "Suivi de la santé, de la latence et des erreurs sur toute la plateforme, avec alertes proactives.",
        },
        {
          title: "Mises à jour sans interruption",
          desc: "Déploiement continu sans interruption de service et fenêtres de maintenance planifiées.",
        },
        {
          title: "Revues des accès",
          desc: "Les actions administratives sont journalisées et revues ; les permissions suivent les rôles, pas les habitudes.",
        },
      ],
    },
    compliance: {
      label: "CONFORMITÉ",
      title: "Prêt pour la réglementation, partout",
      lede: "Opseron est conçu pour qu'on puisse bâtir un programme de conformité dessus — pas pour que la conformité devienne votre projet.",
      items: [
        {
          title: "CNDP Loi 09-08",
          desc: "Droits des personnes, consentement et suppression intégrés aux modules CRM et marketing.",
        },
        {
          title: "RGPD",
          desc: "Registres de traitement, workflows d'export et d'effacement, et journaux qui soutiennent la responsabilité.",
        },
        {
          title: "Règles fiscales locales",
          desc: "Taux de taxes, cotisations et règles de déclaration configurables par pays — TVA, VAT, sales tax, cotisations sociales.",
        },
        {
          title: "Garanties contractuelles",
          desc: "Les contrats Enterprise incluent les clauses de traitement, les engagements de disponibilité et les avenants sécurité.",
        },
      ],
    },
    cta: {
      kicker: "AUDITEZ-NOUS",
      titleA: "Voyez les",
      titleEm: "contrôles",
      titleB: "pendant la démo.",
      sub: "30 minutes, vos scénarios — architecture de sécurité comprise.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Parler aux ventes", href: "/contact" },
    },
  },

  about: {
    title: "À propos d'Opseron — l'entreprise derrière la plateforme",
    description:
      "Opseron existe parce que les entreprises devraient tourner sur un seul système, pas sur un patchwork d'outils. Découvrez notre mission, nos principes et l'ingénierie derrière la plateforme.",
    hero: {
      kicker: "À PROPOS D'OPSERON",
      titleA: "Les entreprises devraient tourner sur",
      titleEm: "un seul",
      titleB: "système.",
      sub: "Nous construisons le système d'exploitation de l'entreprise : CRM, ERP, MRP, RH et BI sur un modèle de données unique, à un prix qu'une entreprise mid-market peut réellement payer.",
    },
    story: {
      label: "L'HISTOIRE",
      title: "Construit de zéro, pas assemblé",
      paragraphs: [
        "Opseron est né d'une observation simple : la plupart des entreprises n'ont pas un problème de logiciel, elles ont un problème d'éparpillement. Huit outils, douze connexions, cinq feuilles Excel — et la personne qui les relie est souvent un salarié qui a déjà un travail à plein temps.",
        "Nous avons donc construit l'inverse : un modèle de données unique, enveloppé d'un bus d'événements, où chaque module partage les mêmes clients, produits, équipes et événements. Un devis devient une commande, une commande devient une facture, une facture devient une écriture — automatiquement, à chaque fois, sans humain au milieu.",
        "Nous sommes une entreprise pilotée par l'ingénierie, sans siège social en particulier et partout à la fois. Notre équipe travaille dans le monde entier, la plateforme tourne sur l'infrastructure de votre choix, et le produit se démontre plutôt qu'il ne se promet.",
      ],
    },
    numbers: [
      { value: "24+", label: "modules sur un modèle de données" },
      { value: "30+", label: "services derrière l'API" },
      { value: "6", label: "langues d'interface, RTL complet" },
      { value: "<24 h", label: "de déploiement standard" },
    ],
    values: {
      label: "LES VALEURS",
      title: "Ce que nous optimisons",
      items: [
        {
          title: "Zéro ressaisie",
          desc: "Chaque fonctionnalité est jugée par une question : est-ce que ça supprime de la saisie, ou est-ce que ça en ajoute ?",
        },
        {
          title: "Une seule source de vérité",
          desc: "Les données sont écrites une fois et fiables partout. Pas de duel de référentiels, pas de casse-tête de rapprochement.",
        },
        {
          title: "Toujours le temps réel",
          desc: "La pensée par batch, c'est pour les entreprises par batch. La plateforme réagit aux événements.",
        },
        {
          title: "Vélocité client",
          desc: "Le but d'un logiciel, c'est que lundi soit meilleur que vendredi. Nous livrons en conséquence.",
        },
      ],
    },
    principles: {
      label: "LES PRINCIPES",
      title: "Comment nous construisons",
      items: [
        "Livrer petit, livrer souvent — déploiements continus et non cassants.",
        "Ouvert par défaut — API, webhooks et exports sont des citoyens de première classe.",
        "La sécurité est une architecture, pas une checklist.",
        "Garder un humain dans la boucle — l'automatisation propose, les gens décident.",
        "La plateforme doit être ennuyeuse à exploiter : sauvegardes, supervision et mises à jour gérées.",
      ],
    },
    cta: {
      kicker: "VENEZ VOIR",
      titleA: "Rencontrez le",
      titleEm: "système,",
      titleB: "pas les slides.",
      sub: "Une plateforme fonctionnelle, vos scénarios, trente minutes.",
      primary: { label: "Réserver une démo", href: "/contact" },
      secondary: { label: "Lire le blog", href: "/blog" },
    },
  },

  contact: {
    title: "Contacter Opseron — démo ou questions commerciales",
    description:
      "Réservez une démo de 30 minutes sur vos scénarios, ou parlez à notre équipe de tarifs, migration et déploiement. Réponse sous 24 h.",
    hero: {
      kicker: "CONTACT",
      titleA: "Parlez à des",
      titleEm: "humains",
      titleB: "qui livrent.",
      sub: "Réservez une démo, posez une question de migration, ou posez simplement une question difficile. Une vraie personne répond sous 24 h.",
    },
    form: {
      name: "Nom complet",
      email: "Email professionnel",
      company: "Entreprise",
      size: "Taille de l'entreprise",
      sizes: ["1 à 19 personnes", "20 à 99 personnes", "100 à 499 personnes", "500 à 999 personnes", "1 000+ personnes"],
      country: "Pays / région",
      message: "Que voulez-vous faire tourner sur un seul système ?",
      messagePlaceholder: "ex. ventes, fabrication et finance pour une entreprise de 120 personnes...",
      submit: "Envoyer le message",
      submitMailto: "Envoyer",
      error: "Merci de renseigner votre nom, votre email et votre message.",
      success: "Merci — votre message est prêt dans votre application d'email. Nous répondons sous 24 h.",
      required: "Requis",
    },
    info: {
      label: "LIGNES DIRECTES",
      title: "Ou écrivez-nous directement",
      lede: "Pour tout le reste, il y a des humains.",
      items: [
        { title: "Ventes", desc: "sales@opseron.com", href: "mailto:sales@opseron.com" },
        { title: "Général", desc: "hello@opseron.com", href: "mailto:hello@opseron.com" },
        { title: "Plateforme", desc: "Découvrir la plateforme", href: "/platform" },
        { title: "Docs", desc: "Documentation développeur & admin", href: "https://github.com/Opseron/Opseron" },
      ],
    },
    response: {
      label: "DÉLAIS DE RÉPONSE",
      title: "Ce qui se passe ensuite",
      items: [
        { title: "24 heures", desc: "Un humain répond à votre message — pas un bot, pas une séquence." },
        { title: "Démo sous la semaine", desc: "Nous planifions votre démo de 30 minutes avec un ingénieur qui connaît le produit." },
        { title: "Déploiement en 24 h", desc: "Si vous décidez d'avancer, votre bac à sable devient votre système de production." },
      ],
    },
  },

  blogIndex: {
    title: "Blog — gérer une entreprise sur un seul système | Opseron",
    description:
      "Articles pratiques sur ERP, CRM, MRP, RH, protection des données et la gestion des opérations sans éparpillement d'outils. Par l'équipe Opseron.",
    hero: {
      kicker: "LE JOURNAL",
      titleA: "Notes sur la gestion",
      titleEm: "d'une entreprise",
      titleB: "avec soin.",
      sub: "Des textes pratiques sur les opérations, les logiciels et les maths de l'éparpillement. Pas de communiqués.",
      intro: [
        "Ce journal est l'endroit où l'équipe Opseron écrit sur ce que représente la gestion d'une entreprise sur un seul système : les décisions ERP, CRM, MRP, RH et supply chain, les maths de l'éparpillement d'outils, la protection des données, et les rituels opérationnels qui séparent les organisations qui grandissent de celles qui plafonnent.",
        "Nous ne publions pas de communiqués. Chaque article part d'un problème rencontré en production — un devis mort dans un tableur, une piste d'audit qui a mis trois semaines à reconstituer, une mise en production qui aurait dû prendre un jour et en a pris un trimestre. Quand nous écrivons sur les prix, les modules ou l'architecture, les chiffres sont ceux que paient nos clients et sur lesquels tourne notre plateforme.",
      ],
    },
    readTime: "min de lecture",
    noPosts: "Aucun article dans cette langue pour le moment. L'édition anglaise en compte davantage.",
    backToBlog: "Retour au journal",
    categories: ["Opérations", "ERP", "MRP", "Conformité"],
  },

  notFound: {
    kicker: "ERREUR 404 — COORDONNÉES PERDUES",
    titleA: "Cette page",
    titleEm: "n'existe",
    titleB: "pas.",
    sub: "Le système n'a rien trouvé à cette adresse. Tout le reste fonctionne normalement.",
    home: { label: "Retour à l'accueil", href: "/" },
    explore: { label: "Découvrir la plateforme", href: "/platform" },
  },

  legal: {
    privacy: {
      title: "Politique de confidentialité | Opseron",
      description: "Comment Opseron Technologies collecte, utilise et protège les données personnelles — conforme CNDP Loi 09-08 et RGPD.",
      heading: "Politique de confidentialité",
      updated: "Dernière mise à jour : 4 août 2026",
      intro: "Cette politique explique comment Opseron Technologies (Opseron, nous) collecte, utilise et protège les données personnelles lorsque vous visitez notre site ou utilisez la plateforme Opseron.",
      sections: [
        {
          heading: "Qui nous sommes",
          body: "Opseron Technologies est la société qui exploite ce site et la plateforme Opseron. Pour toute question relative à la vie privée, écrivez à hello@opseron.com — une personne répond.",
        },
        {
          heading: "Ce que nous collectons",
          body: "Nous collectons les informations que vous nous donnez et celles générées par votre usage du service.",
          list: [
            "Données de compte : nom, e-mail professionnel, entreprise et identifiants.",
            "Données d'usage : pages visitées, fonctionnalités utilisées, activité et indicateurs de performance.",
            "Données transactionnelles : commandes, factures et demandes d'assistance.",
            "Communications : messages envoyés via les formulaires ou par e-mail.",
            "Données des utilisateurs finaux : si vous êtes client de l'un de nos clients, nous traitons ces données pour le compte de ce client, dans le cadre d'un accord de traitement.",
          ],
        },
        {
          heading: "Comment nous les utilisons",
          body: "Nous utilisons les données personnelles pour fournir le service, le sécuriser, assurer le support, améliorer le produit et — avec votre consentement — vous informer.",
          list: [
            "Exploiter, maintenir et sécuriser la plateforme.",
            "Assurer le support et répondre aux demandes.",
            "Envoyer des notifications de service et, avec consentement, des communications marketing.",
            "Analyser l'usage pour améliorer les performances et les fonctionnalités.",
            "Respecter nos obligations légales.",
          ],
        },
        {
          heading: "Bases légales",
          body: "Nous traitons les données personnelles sur les bases suivantes : exécution d'un contrat, intérêt légitime, consentement et obligation légale. Vous pouvez retirer votre consentement à tout moment.",
        },
        {
          heading: "Partage et sous-traitants",
          body: "Nous ne vendons jamais de données personnelles. Nous pouvons partager des données avec des sous-traitants qui aident à exploiter le service (hébergement, e-mail, outils de support), dans le cadre de contrats qui les lient à vos instructions. La liste complète des sous-traitants est disponible sur demande.",
        },
        {
          heading: "Conservation et sécurité",
          body: "Les données sont conservées seulement le temps nécessaire aux finalités ci-dessus, ou comme l'exige la loi. Les données en transit et au repos sont chiffrées ; l'accès est contrôlé par rôles et audité. En cas de violation affectant vos données, nous vous notifions ainsi que les autorités compétentes, comme l'exige la loi.",
          list: [
            "Chiffrement en transit (TLS) et au repos.",
            "Contrôle d'accès par rôles et journaux d'audit.",
            "Sauvegardes automatisées avec restauration testée.",
            "Suppression sur demande, sans conservation silencieuse.",
          ],
        },
        {
          heading: "Vos droits",
          body: "Selon votre lieu de résidence, vous pouvez avoir le droit d'accéder à vos données, de les corriger, de les supprimer ou de les exporter, de vous opposer à leur traitement ou d'en demander la limitation, et de demander la portabilité. Nous honorons ces droits au titre de la CNDP Loi 09-08 (Maroc) et du RGPD (Europe), y compris pour les utilisateurs finaux de nos clients, par l'intermédiaire du client.",
          list: [
            "Droit d'accès",
            "Droit de rectification",
            "Droit à l'effacement",
            "Droit à la portabilité",
            "Droit d'opposition et de limitation",
          ],
        },
        {
          heading: "Cookies et technologies similaires",
          body: "Nous utilisons des cookies essentiels pour faire fonctionner le service et des cookies d'analyse facultatifs pour comprendre l'usage global. Vous pouvez contrôler les cookies dans votre navigateur ; la plateforme fonctionne sans cookies facultatifs.",
        },
        {
          heading: "Transferts internationaux",
          body: "Nous proposons la résidence des données dans la région de votre choix. Lorsque des données traversent les frontières, nous nous appuyons sur les clauses contractuelles types et des garanties équivalentes.",
        },
        {
          heading: "Modifications de cette politique",
          body: "Nous pouvons mettre à jour cette politique à mesure que le service évolue. Les changements importants sont annoncés sur cette page et, le cas échéant, par e-mail. La date d'effet ci-dessus indique toujours la version en vigueur.",
        },
      ],
      contact: "Une question sur cette politique ou vos données ? Écrivez-nous — nous répondons sous 72 heures.",
    },
    terms: {
      title: "Conditions générales | Opseron",
      description: "Les conditions qui régissent l'utilisation du site opseron.com et de la plateforme Opseron par les clients et les visiteurs.",
      heading: "Conditions générales",
      updated: "Dernière mise à jour : 4 août 2026",
      intro: "Les présentes conditions régissent votre utilisation de la plateforme Opseron et de ce site. En créant un compte ou en utilisant le service, vous les acceptez. Pour les clients, le bon de commande et les présentes conditions constituent la convention.",
      sections: [
        {
          heading: "Le service",
          body: "Opseron fournit une plateforme intégrée de gestion d'entreprise (ERP, CRM, MRP, RH et plus) accessible via internet. Nous l'améliorons en continu : des fonctionnalités peuvent être ajoutées, modifiées ou retirées avec un préavis raisonnable.",
        },
        {
          heading: "Comptes et accès",
          body: "Vous êtes responsable des comptes de votre espace de travail, y compris des actions de vos utilisateurs et de la confidentialité des identifiants. Nous pouvons suspendre un accès utilisé en violation de ces conditions.",
          list: [
            "Un compte par personne, avec des permissions par rôles.",
            "Gardez vos identifiants confidentiels ; signalez tout usage abusif.",
            "Fournissez des informations d'entreprise et de facturation exactes.",
          ],
        },
        {
          heading: "Tarifs et paiement",
          body: "Les offres sont facturées par utilisateur et par mois (ou selon convention). Les factures sont exigibles aux conditions énoncées. Un retard de paiement peut entraîner une suspension après préavis. Les changements de prix pour la prochaine période de renouvellement sont annoncés au moins 30 jours à l'avance.",
        },
        {
          heading: "Usage acceptable",
          body: "Vous ne devez pas utiliser le service pour enfreindre la loi, envoyer des messages commerciaux non sollicités, stocker du contenu illégal, ou tenter d'accéder sans autorisation à la plateforme, à nos systèmes ou aux données d'autres clients.",
          list: [
            "Aucun contenu illégal ou contrefaisant.",
            "Pas de spam ni d'abus des fonctions de messagerie.",
            "Pas de prospection, de scraping ou d'automatisation non autorisée.",
            "Pas de rétro-ingénierie au-delà de ce que la loi autorise.",
          ],
        },
        {
          heading: "Vos données",
          body: "Les données que vous mettez dans la plateforme vous appartiennent. Nous les traitons pour fournir le service, nous ne les vendons pas, et nous les supprimons à la résiliation. En tant que sous-traitant des données de vos utilisateurs finaux, nous suivons vos instructions dans le cadre d'un accord de traitement.",
        },
        {
          heading: "Disponibilité et support",
          body: "Nous visons une disponibilité mensuelle de 99,9 % pour la plateforme, hors maintenances programmées. Les offres standard incluent un support avec des délais de réponse annoncés ; les contrats Enterprise ajoutent des SLA dédiés et des contacts dédiés.",
        },
        {
          heading: "Propriété intellectuelle",
          body: "La plateforme, sa conception et sa documentation appartiennent à Opseron Technologies. Vous conservez tous les droits sur vos données. Nous vous accordons un droit d'utilisation non exclusif et non transférable du service pour votre activité pendant la durée de votre abonnement.",
        },
        {
          heading: "Confidentialité",
          body: "Chaque partie garde confidentielles les informations non publiques de l'autre. Cela couvre vos données, nos tarifs et notre architecture, ainsi que tout élément marqué ou raisonnablement compris comme confidentiel.",
        },
        {
          heading: "Limitation de responsabilité",
          body: "Le service est fourni avec une diligence raisonnable. Dans la mesure permise par la loi, notre responsabilité totale est limitée aux frais que vous avez payés au cours des douze mois précédant la réclamation. Nous ne sommes pas responsables des dommages indirects ou consécutifs, y compris la perte de profits ou de données.",
        },
        {
          heading: "Durée et résiliation",
          body: "Votre abonnement se renouvelle pour la durée convenue. Vous pouvez résilier au renouvellement ; l'espace de travail reste disponible jusqu'à la fin de la période payée et vos données peuvent être exportées jusqu'à la clôture du compte. Nous pouvons résilier avec préavis si vous violez ces conditions sans remédier à la violation sous 30 jours.",
        },
        {
          heading: "Modifications et droit applicable",
          body: "Nous pouvons mettre à jour ces conditions avec un préavis raisonnable ; l'usage continu après le préavis vaut acceptation. Ces conditions sont régies par le droit du Royaume du Maroc et les parties se soumettent à la juridiction de ses tribunaux.",
        },
      ],
      contact: "Une question sur ces conditions ? Écrivez-nous — nous répondons à chaque message.",
    },
  },
};

export default content;
