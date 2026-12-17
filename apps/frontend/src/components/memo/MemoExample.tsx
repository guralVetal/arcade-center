import { useState } from "react";
import Todos from "./Todos.js";

export const MemoExample = () => {
  const [count, setCount] = useState(0);
  const [todos] = useState<string[]>(["todo 1", "todo 2"]);

  const increment = () => {
    setCount((c) => c + 1);
  };

  // Source did not actually wire setTodos to anything; preserving behavior.
  const noop = () => undefined;

  return (
    <>
      <Todos todos={todos} setTodos={noop} />
      <hr />
      <div>
        Count: {count}
        <button onClick={increment}>+</button>
      </div>
    </>
  );
};
