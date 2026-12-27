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
  // Another business chosen meanwhile is another register.
  return <RegisterApp key={business.id} {...access} day={day} menu={menu} />;
}
