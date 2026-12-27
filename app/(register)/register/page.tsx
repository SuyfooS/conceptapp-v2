import { getRegisterDay, getRegisterMenu } from "@db/register";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { baseWording, translator } from "../../(app)/wording";
import { registerAccess } from "./register-access";
import { RegisterApp } from "./register-app";

export async function generateMetadata(): Promise<Metadata> {
  // Page titles stay in the app's own words.
  const t = translator(baseWording, "app.register");
  return { title: t("metaTitle") };
}

// The register (R2), for whoever holds register.view while the module is on;
// the not-found screen for everyone else, and before its migration reaches
// the project. Reached from Today's row.
export default async function RegisterPage() {
  const access = await registerAccess();
  if (!access) notFound();
  const { business } = access;
  const [day, menu] = await Promise.all([
    getRegisterDay(business.id),
    getRegisterMenu(business.id),
  ]);
  if (!day || !menu || menu === "same") notFound();
  // Another person's, business's or role's is another register: Next keeps a
  // screen's state, and nothing of the last one shows or is recorded in it.
  return (
    <RegisterApp
      key={`${access.userId}:${business.id}:${access.runs}`}
      {...access}
      day={day}
      menu={menu}
    />
  );
}
