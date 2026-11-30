import { redirect } from "next/navigation";

// 소개 화면 없이 바로 홈(날짜별 종목 목록)으로 들어간다.
export default function RootPage() {
  redirect("/dashboard");
}
