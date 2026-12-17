import { useState } from "react";
import InputField from "../components/InputField.js";
import TodoList from "../components/TodoList.js";
import TopPanel from "../components/TopPanel.js";
import { useAppDispatch } from "../store/hooks.js";
import { addTodo } from "../store/slices/todo.js";

const TodoPage = () => {
  const [text, setText] = useState("");
  const dispatch = useAppDispatch();

  const addTask = () => {
    dispatch(addTodo({ text }));
    setText("");
  };

  return (
    <div className="todo-tab">
      <TopPanel />
      <h1>Todo tasks</h1>
      <InputField text={text} handleSubmit={addTask} handleInput={setText} />
      <TodoList />
    </div>
  );
};

export default TodoPage;
