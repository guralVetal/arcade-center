import { useAppSelector } from "../store/hooks.js";
import TodoItem from "./TodoItem.js";

const TodoList = () => {
  const todos = useAppSelector((state) => state.todos.todos);
  return (
    <ul>
      {todos.map((todo) => (
        <TodoItem key={todo.id} {...todo} />
      ))}
    </ul>
  );
};

export default TodoList;
