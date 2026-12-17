import { memo } from "react";

interface TodosProps {
  todos: string[];
  addTodo: () => void;
}

const Todos = ({ todos, addTodo }: TodosProps) => {
  return (
    <>
      <h2>My Todos</h2>
      {todos.map((todo, index) => (
        <p key={index}>{todo}</p>
      ))}
      <button onClick={addTodo}>Add Todo</button>
    </>
  );
};

export default memo(Todos);
