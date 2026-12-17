import { useMemo, useState } from "react";

const expensiveCalculation = (num: number): number => {
  console.log("Розрахунок...");
  for (let i = 0; i < 1000000000; i++) {
    num += 1;
  }
  return num;
};

export const UseMemoExampleWith = () => {
  const [count, setCount] = useState(0);
  const [todos, setTodos] = useState<string[]>([]);
  const calculation = useMemo(() => expensiveCalculation(count), [count]);

  const increment = () => {
    setCount((c) => c + 1);
  };
  const addTodo = () => {
    setTodos((t) => [...t, "New Todo"]);
  };

  return (
    <div>
      <div>
        <h2>My Todos</h2>
        {todos.map((todo, index) => (
          <p key={index}>{todo}</p>
        ))}
        <button onClick={addTodo}>Add Todo</button>
      </div>
      <hr />
      <div>
        Count: {count}
        <button onClick={increment}>+</button>
        <h2>Марнотратний розрахунок</h2>
        {calculation}
      </div>
    </div>
  );
};
