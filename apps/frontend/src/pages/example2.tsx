import { Card } from "antd";
import UserProfile from "../components/UserProfile.js";

export const ExamplePage2 = () => {
  return (
    <>
      <h2>Приклади: </h2>
      <div className="example-page-cards example-page-body">
        <Card title="Приклад роботи useEffect хука2" className="card-new">
          <UserProfile />
        </Card>
      </div>
    </>
  );
};
