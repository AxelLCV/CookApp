import express from "express";
import cors from "cors";
import helmet from "helmet";
import { authMiddleware, logger, errorHandler } from "./middlewares/index.js";
import { localizeResponses } from "./utils/languages.js";
import { UPLOADS_DIR } from "./middlewares/upload.middleware.js";
import { authRoutes, recipesRoutes, householdsRoutes, departmentsRoutes, ingredientsRoutes, ustensilsRoutes, unitsRoutes, categoriesRoutes, tagsRoutes, beveragesRoutes, beverageCategoriesRoutes, countriesRoutes, regionsRoutes, uploadsRoutes, languagesRoutes, meRoutes, collectionsRoutes, usersRoutes, mealTypesRoutes, plannerRoutes } from "./routes/v1/index.js";


const allowedOrigins = [
  // Capacitor WebView origins (Android default scheme, iOS for later)
  'https://localhost',
  'capacitor://localhost',
  // Vite dev server, for testing the frontend in a browser against this API
  'http://localhost:5173',
]

const app = express();
// Railway terminates TLS at its proxy; trust its X-Forwarded-Proto so req.protocol reports https.
app.set('trust proxy', 1);
// Middleware configuration
// The app runs on another origin than this API, so it must be allowed to display uploaded photos.
app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
app.use(express.json());
app.use(express.urlencoded({ extended: false }));
app.use(cors({
  origin: (origin, callback) => {
    if (!origin) return callback(null, true)
    if (allowedOrigins.includes(origin)) {
      callback(null, true)
    } else {
      callback(null, false)
    }
  },
  credentials: true,
}))
app.use(logger);

app.get('/health', (req, res) => {
  res.json({ status: 'ok' });
});

// Uploaded recipe photos are served publicly, no auth needed to view them.
app.use("/uploads/files", express.static(UPLOADS_DIR));

//Authentification routes
app.use("/auth",authRoutes);

// Public: the sign-up form needs the list before there is an account.
app.use("/languages",languagesRoutes);

app.use(authMiddleware);
app.use(localizeResponses);

app.use("/recipes",recipesRoutes);
app.use("/households",householdsRoutes);
app.use("/households",plannerRoutes);
app.use("/meal-types",mealTypesRoutes);
app.use("/departments",departmentsRoutes);
app.use("/ingredients",ingredientsRoutes);
app.use("/ustensils",ustensilsRoutes);
app.use("/units",unitsRoutes);
app.use("/categories",categoriesRoutes);
app.use("/tags",tagsRoutes);
app.use("/beverages",beveragesRoutes);
app.use("/beverage-categories",beverageCategoriesRoutes);
app.use("/countries",countriesRoutes);
app.use("/regions",regionsRoutes);
app.use("/uploads",uploadsRoutes);
app.use("/me",meRoutes);
app.use("/collections",collectionsRoutes);
app.use("/users",usersRoutes);

app.use(errorHandler);

export default app;