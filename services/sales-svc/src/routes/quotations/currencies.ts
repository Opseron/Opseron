import { Router, Request, Response } from "express";

const router = Router();

/** Supported currencies with exchange rates relative to USD */
export const CURRENCIES: { code: string; name: string; symbol: string; exchangeRate: number }[] = [
  { code: "MAD", name: "Moroccan Dirham",    symbol: "د.م.", exchangeRate: 10.05  },
  { code: "USD", name: "US Dollar",          symbol: "$",   exchangeRate: 1.0    },
  { code: "EUR", name: "Euro",               symbol: "€",   exchangeRate: 0.92   },
  { code: "GBP", name: "British Pound",      symbol: "£",   exchangeRate: 0.79   },
  { code: "JPY", name: "Japanese Yen",       symbol: "¥",   exchangeRate: 149.50 },
  { code: "CAD", name: "Canadian Dollar",    symbol: "CA$", exchangeRate: 1.36   },
  { code: "AUD", name: "Australian Dollar",  symbol: "A$",  exchangeRate: 1.53   },
  { code: "CHF", name: "Swiss Franc",        symbol: "Fr",  exchangeRate: 0.90   },
  { code: "CNY", name: "Chinese Yuan",       symbol: "¥",   exchangeRate: 7.24   },
  { code: "INR", name: "Indian Rupee",       symbol: "₹",   exchangeRate: 83.12  },
  { code: "BRL", name: "Brazilian Real",     symbol: "R$",  exchangeRate: 4.97   },
  { code: "MXN", name: "Mexican Peso",       symbol: "MX$", exchangeRate: 17.15  },
  { code: "SGD", name: "Singapore Dollar",   symbol: "S$",  exchangeRate: 1.34   },
  { code: "AED", name: "UAE Dirham",         symbol: "د.إ", exchangeRate: 3.67   },
  { code: "SAR", name: "Saudi Riyal",        symbol: "﷼",   exchangeRate: 3.75   },
  { code: "QAR", name: "Qatari Riyal",       symbol: "﷼",   exchangeRate: 3.64   },
  { code: "KWD", name: "Kuwaiti Dinar",      symbol: "د.ك", exchangeRate: 0.31   },
  { code: "BHD", name: "Bahraini Dinar",     symbol: "BD",  exchangeRate: 0.38   },
  { code: "OMR", name: "Omani Rial",         symbol: "﷼",   exchangeRate: 0.38   },
  { code: "DZD", name: "Algerian Dinar",     symbol: "دج",  exchangeRate: 134.50 },
  { code: "TND", name: "Tunisian Dinar",     symbol: "DT",  exchangeRate: 3.12   },
  { code: "EGP", name: "Egyptian Pound",     symbol: "£",   exchangeRate: 30.90  },
  { code: "ZAR", name: "South African Rand", symbol: "R",   exchangeRate: 18.63  },
];

/** GET /currencies — returns all supported currencies with exchange rates */
router.get("/", (_req: Request, res: Response) => {
  res.json(CURRENCIES);
});

export default router;
