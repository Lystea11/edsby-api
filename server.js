import express from "express";
import cors from "cors";

const app = express();
const PORT = process.env.PORT || 3000;

// ===== CONFIG =====

// Set this in Railway ENV variables
const API_KEY = process.env.API_KEY || "dev-secret";

// Cache duration (ms)
const CACHE_TTL = 60 * 1000; // 60 seconds

// ===== STATE =====

let sessionIdEdsby = null;

// Cache structure:
// {
//   "CLASS_NAME": { data, timestamp }
// }
const cache = {};

// ===== CLASS CONFIG =====

const CLASS_CONFIG = {
  "DATA_SCIENCE": {
    url: "https://asij.edsby.com/core/node.json/5168422/9831947/5168422?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=4390734"
  },
  "DEEP_LEARNING": {
    url: "https://asij.edsby.com/core/node.json/5167963/9999551/5167963?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=4867542"
  },
  "AP_CSA": {
    url: "https://asij.edsby.com/core/node.json/5167579/9830621/5167579?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=3412805"
  },
  "PHYSICS": {
    url: "https://asij.edsby.com/core/node.json/5167510/9830392/5167510?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=1837778"
  },
  "ALGEBRA_2": {
    url: "https://asij.edsby.com/core/node.json/5167320/9829915/5167320?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=1837777"
  },
  "APUSH": {
    url: "https://asij.edsby.com/core/node.json/5167181/9829668/5167181?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=1837815"
  },
  "AP_LANG": {
    url: "https://asij.edsby.com/core/node.json/5167058/9829366/5167058?xds=MyWorkAssessmentPane&unit=all&student=2604538&model=1837810"
  }
};

// ===== MIDDLEWARE =====

app.use(cors());
app.use(express.json());

// API key protection
app.use((req, res, next) => {
  const auth = req.headers.authorization;

  if (!auth || auth !== `Bearer ${API_KEY}`) {
    return res.status(401).json({
      ok: false,
      error: "Unauthorized"
    });
  }

  next();
});

// ===== ROUTES =====

app.get("/", (req, res) => {
  res.json({
    ok: true,
    message: "Edsby API running",
    classes: Object.keys(CLASS_CONFIG)
  });
});

// ===== COOKIE MANAGEMENT =====

app.get("/cookies", (req, res) => {
  res.json({
    hasCookie: sessionIdEdsby !== null
  });
});

app.post("/cookies", (req, res) => {
  const { session_id_edsby } = req.body;

  if (!session_id_edsby) {
    return res.status(400).json({
      ok: false,
      error: "Missing session_id_edsby"
    });
  }

  sessionIdEdsby = session_id_edsby;

  // Clear cache on new session
  Object.keys(cache).forEach(k => delete cache[k]);

  res.json({
    ok: true,
    message: "Session updated"
  });
});

// ===== DATA ENDPOINT =====

app.get("/data", async (req, res) => {
  const className = req.query.class;

  if (!className) {
    return res.status(400).json({
      ok: false,
      error: "Missing class parameter"
    });
  }

  if (!sessionIdEdsby) {
    return res.status(401).json({
      ok: false,
      error: "No session cookie"
    });
  }

  const config = CLASS_CONFIG[className];

  if (!config) {
    return res.status(404).json({
      ok: false,
      error: "Invalid class"
    });
  }

  // ===== CACHE CHECK =====

  const cached = cache[className];

  if (cached && Date.now() - cached.timestamp < CACHE_TTL) {
    return res.json({
      ok: true,
      class: className,
      cached: true,
      data: cached.data
    });
  }

  // ===== FETCH FROM EDSBY =====

  try {
    const response = await fetch(config.url, {
      headers: {
        "Cookie": `session_id_edsby=${sessionIdEdsby}`,
        "Accept": "application/json, text/plain, */*",
        "X-Requested-With": "XMLHttpRequest",
        "Referer": "https://asij.edsby.com/"
      }
    });

    const text = await response.text();

    if (response.status === 304) {
      return res.status(502).json({
        ok: false,
        error: "Received 304 but no cached data available"
      });
    }

    if (!response.ok) {
      return res.status(response.status).json({
        ok: false,
        error: "Edsby request failed",
        status: response.status,
        body: text
      });
    }

    let data;
    try {
      data = JSON.parse(text);
    } catch (e) {
      return res.status(500).json({
        ok: false,
        error: "Invalid JSON from Edsby",
        body: text
      });
    }

    // Store in cache
    cache[className] = {
      data,
      timestamp: Date.now()
    };

    return res.json({
      ok: true,
      class: className,
      cached: false,
      data
    });

  } catch (err) {
    return res.status(500).json({
      ok: false,
      error: err.message
    });
  }
});

// ===== START SERVER =====

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server running on port ${PORT}`);
});