import { z } from "zod";

export const PersonNameSchema = z.string().trim().min(1).brand<"PersonName">();
export type PersonName = z.infer<typeof PersonNameSchema>;

type GreetingProps = {
  name: PersonName;
};

export function Greeting({ name }: GreetingProps) {
  return <p>Hello, {name}!</p>;
}
