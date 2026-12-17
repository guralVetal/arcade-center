import { memo } from "react";

interface TodosProps {
  todos: string[];
  setTodos: () => void;
}

const Todos = ({ todos, setTodos }: TodosProps) => {
  return (
    <>
      <h2>My Todos</h2>
      {todos.map((todo, index) => (
        <p key={index}>{todo}</p>
      ))}
      <button onClick={setTodos}>Add Todo</button>
    </>
  );
};

export default memo(Todos);
