import { useState } from "react";

type Props = {
  patchVvUrl?: string;
  patchVhUrl?: string;
  mmsi?: string;
  scene?: string;
};

export default function SarPatchPreview({ patchVvUrl, patchVhUrl, mmsi, scene }: Props) {
  const [polarization, setPolarization] = useState<"vv" | "vh">("vv");

  const activeUrl = polarization === "vv" ? patchVvUrl : patchVhUrl;
  const hasVv = !!patchVvUrl;
  const hasVh = !!patchVhUrl;
  const hasAny = hasVv || hasVh;

  if (!hasAny) {
    return (
      <div className="bg-muted rounded-lg p-4 text-center text-xs text-muted-foreground">
        Patch image not available
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        {hasVv && (
          <button
            onClick={() => setPolarization("vv")}
            className={`flex-1 px-2 py-1 rounded text-xs font-medium transition border ${
              polarization === "vv"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted text-muted-foreground border-muted"
            }`}
          >
            VV
          </button>
        )}
        {hasVh && (
          <button
            onClick={() => setPolarization("vh")}
            className={`flex-1 px-2 py-1 rounded text-xs font-medium transition border ${
              polarization === "vh"
                ? "bg-primary text-primary-foreground border-primary"
                : "bg-muted text-muted-foreground border-muted"
            }`}
          >
            VH
          </button>
        )}
      </div>

      {activeUrl ? (
        <img
          src={activeUrl}
          alt={`SAR patch ${polarization} - Scene ${scene || "unknown"}`}
          className="w-full rounded-lg border border-border bg-muted"
          style={{ maxHeight: "250px", objectFit: "contain" }}
          onError={(e) => {
            e.currentTarget.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 100 100'%3E%3Crect width='100' height='100' fill='%23e5e7eb'/%3E%3Ctext x='50' y='50' text-anchor='middle' dominant-baseline='middle' font-size='14' fill='%23666'%3EImage failed to load%3C/text%3E%3C/svg%3E";
          }}
        />
      ) : (
        <div className="bg-muted rounded-lg p-8 text-center text-xs text-muted-foreground">
          Patch {polarization.toUpperCase()} not available
        </div>
      )}
    </div>
  );
}
