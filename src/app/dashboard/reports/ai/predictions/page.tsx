import { getPredictions } from "./actions";
import PredictionsClient from "./PredictionsClient";

export const metadata = {
  title: "AI Predictions - Reports",
};

export default async function PredictionsPage() {
  const predictionsData = await getPredictions();

  return (
    <div className="flex-1 space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight text-white">AI Predictions</h2>
          <p className="text-slate-400">
            Early-warning indicators computed from this school's current records. These are not statistical forecasts.
          </p>
        </div>
      </div>
      <PredictionsClient initialData={predictionsData} />
    </div>
  );
}
