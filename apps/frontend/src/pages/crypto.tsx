import { useState, useEffect, useCallback } from "react";
import { api } from "../api/endpoints.js";
import { Carousel, Spin, Alert, Card } from "antd";
import { cryptoCurrencies } from "../lib/temp-data.js";
import { CryptoChart } from "../components/charts/CryptoChart.js";
import TopPanel from "../components/TopPanel.js";

// TODO(types): tighten when finance domain types in @pkg/shared expose tickersHistory.
type CryptoSeries = { tickersHistory?: { bid?: { close?: number; updatedAt?: string }[] } };

export const CryptoPage = () => {
  const [cryptoData, setCryptoData] = useState<Record<string, CryptoSeries>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadCryptoData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const allData = await Promise.all(
        cryptoCurrencies.map(async (r) => {
          const response = await api.finance.cryptocurrency(r.id);
          // shape: { data: ... }, source forwarded response.data.data
          const inner = (response as unknown as { data?: CryptoSeries }).data ?? (response as unknown as CryptoSeries);
          return { [r.name]: inner };
        })
      );
      const mergedData: Record<string, CryptoSeries> = Object.assign({}, ...allData);
      setCryptoData(mergedData);
    } catch (e) {
      setError("Не вдалося завантажити крипто дані. Спробуйте пізніше.");
      console.error("Помилка завантаження крипто даних:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCryptoData();
    const interval = setInterval(() => {
      void loadCryptoData();
    }, 30 * 60 * 1000);
    return () => clearInterval(interval);
  }, [loadCryptoData]);

  const cryptoSlides = cryptoCurrencies.map((t, index) => (
    <Card key={index} className="crypto-card">
      <CryptoChart data={cryptoData[t.name]} name={t.name} index={index} />
    </Card>
  ));

  return (
    <div className="crypto-tab">
      <TopPanel />
      <div className="crypto-card-title">
        <h1>Криптовалюти</h1>
        <span className="button-refresh" onClick={() => void loadCryptoData()} title="Оновити">
          &#128260;
        </span>
      </div>

      {loading && (
        <Spin tip="Завантаження даних..." size="large" style={{ display: "block", margin: "40px auto" }} fullscreen />
      )}
      {error && <Alert message={error} type="error" showIcon style={{ marginBottom: 20 }} />}

      {!loading && !error && (
        <div className="carousel-block">
          <Carousel arrows draggable speed={1000} dotPosition="right" infinite={false} fade={window.innerWidth > 768}>
            {cryptoSlides}
          </Carousel>
        </div>
      )}
    </div>
  );
};
