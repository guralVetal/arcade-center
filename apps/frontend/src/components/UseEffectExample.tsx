import { useEffect, useState } from "react";

const UseEffectExample = () => {
  function Timer() {
    const [count, setCount] = useState(0);
    const [a, setA] = useState(0);

    useEffect(() => {
      setTimeout(() => {
        setCount((c) => c + 1);
      }, 1000);
    }, [a]);

    return (
      <>
        <h1>
          Я відобразив {count} разів! Саша = {a}
        </h1>
        <button onClick={() => setA(a + 1)}>Increase A</button>
      </>
    );
  }

  return <Timer />;
};

export default UseEffectExample;
