import { call } from "./_axios.js";

export const goverla = {
  cryptoHistory: (id: string, resolution: string) => call<unknown>({
    method: "POST",
    url: "https://api.goverla.ua/graphql",
    headers: { "Content-Type": "application/json" },
    data: {
      operationName: "TickersHistory",
      variables: { id, resolution },
      query: `query TickersHistory($id: ID!, $resolution: TickerHistoryResolution!) {
        tickersHistory(id: $id, resolution: $resolution) {
          bid { close updatedAt __typename }
          ask { close updatedAt __typename }
          __typename
        }
      }`,
    },
  }, "Goverla cryptoHistory"),
};
