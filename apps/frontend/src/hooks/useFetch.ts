import { useState, useEffect } from "react";

const useFetch = <T = unknown>(url: string): [T | null] => {
  const [data, setData] = useState<T | null>(null);

  useEffect(() => {
    fetch(url)
      .then((res) => res.json())
      .then((json: T) => setData(json))
      .catch((err) => console.error(err));
  }, [url]);

  return [data];
};

export default useFetch;
