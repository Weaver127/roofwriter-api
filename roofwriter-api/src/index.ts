import express from "express";
import cors from "cors";
import { inspectionsRouter } from "./routes/inspections.js";
import { photoAnalysisRouter } from "./routes/photoAnalysis.js";

const app = express();
app.use(cors());
app.use(express.json({ limit: "10mb" })); // photos as base64 need a larger body limit than the default 100kb

app.get("/health", (_req, res) => res.json({ status: "ok" }));
app.use("/inspections", inspectionsRouter);
app.use("/", photoAnalysisRouter);

const port = process.env.PORT ? Number(process.env.PORT) : 3001;
app.listen(port, () => {
  console.log(`RoofWriter API listening on :${port}`);
});
