import { useEffect, useLayoutEffect, useRef, useState } from "react";

export const MeasuredHeight = () => {
  const [hightInUseLayoutEffect, setHightInUseLayoutEffect] = useState(0);
  const [messageFromUseEffect, setmessageFromUseEffect] = useState("");
  const divRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    if (divRef.current) {
      const measuredHeight = divRef.current.getBoundingClientRect().height;
      setHightInUseLayoutEffect(measuredHeight);
    }
  }, []);

  useEffect(() => {
    setmessageFromUseEffect(`useEffect: Виміряна висота: ${hightInUseLayoutEffect}`);
  }, [hightInUseLayoutEffect]);

  return (
    <>
      <div
        className="margin-top-10 margin-left-10 margin-right-10"
        ref={divRef}
        style={{ padding: "20px", border: "1px solid red" }}
      >
        Висота цього елемента вимірюється за допомогою UseLayoutEffect
      </div>

      <p>Виміряна висота елемента: {hightInUseLayoutEffect.toFixed()}</p>

      <p>{messageFromUseEffect}</p>
    </>
  );
};
