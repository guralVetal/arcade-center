import { useEffect, useState } from "react";

interface RandomUser {
  picture?: { large?: string };
  name: { first: string; last: string };
  email: string;
}

const UserProfile = () => {
  const [user, setUser] = useState<RandomUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchUserData = async () => {
    try {
      const response = await fetch("https://randomuser.me/api/");
      if (!response.ok) {
        throw new Error(" Network response was not found!");
      }
      const data = (await response.json()) as { results: RandomUser[] };
      setUser(data.results[0] ?? null);
      setLoading(false);
    } catch {
      setError("Failed to fetch user data");
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchUserData();
  }, []);

  if (loading) return <p>Loading...</p>;
  if (error) return <p>Error: {error}</p>;
  return (
    <>
      <h2>Профіль користувача</h2>
      {user && (
        <>
          <img src={user.picture?.large} alt="users" />
          <h3>{`${user.name.first} ${user.name.last}`}</h3>
          <p>Email: {user.email}</p>
        </>
      )}
    </>
  );
};

export default UserProfile;
