import { useEffect, useRef, useState } from "react";

const UseRefExample = () => {
  const [inputValue, setInputValue] = useState("");
  const previousInputValue = useRef("");

  useEffect(() => {
    previousInputValue.current = inputValue;
  }, [inputValue]);

  return (
    <>
      <input
        type="text"
        value={inputValue}
        onChange={(e) => setInputValue(e.target.value)}
      />
      <h2>Поточне значення: {inputValue}</h2>
      <h2>Попереднє значення: {previousInputValue.current}</h2>
    </>
  );
};

export default UseRefExample;
