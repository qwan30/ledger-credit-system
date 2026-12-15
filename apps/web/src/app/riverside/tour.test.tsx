import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { Tour } from "./tour";

const mount = vi.hoisted(() => vi.fn());
vi.mock("./world", () => ({ mount }));

function click(name: RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

describe("Riverside trip", () => {
  it("keeps an expense across visits and clears it on replay", () => {
    render(<Tour />);
    click(/Bắt đầu/);
    expect(screen.getByText("4.500.000 ₫")).toBeVisible();
    click(/Đến công viên/);
    click(/Góp một nửa/);
    click(/Đến chợ/);
    click(/Thêm 200.000/);
    expect(screen.getByText("300.000 ₫")).toBeVisible();
    click(/Đến bến xe/);
    expect(screen.getByText(/thiếu 200.000 ₫/i)).toBeVisible();
    click(/Đổi phương án/);
    click(/Chưa góp/);
    click(/Đến chợ/);
    expect(screen.getByText("800.000 ₫")).toBeVisible();
    click(/Đến bến xe/);
    click(/Chơi lại/);
    click(/Bắt đầu/);
    click(/Đến công viên/);
    expect(screen.getByRole("button", { name: /Góp một nửa/ })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    click(/Góp đủ/);
    click(/Đến chợ/);
    expect(screen.getByText("0 ₫")).toBeVisible();
  });

  it("can start directly in 3D and switch back to the illustrations", () => {
    render(<Tour />);
    click(/Khám phá 3D/);
    click(/Tranh minh họa/);
    expect(screen.getByRole("button", { name: /Chế độ 3D/ })).toBeVisible();
    expect(screen.getByText("4.500.000 ₫")).toBeVisible();
  });

  it("falls back to the same stop and retries 3D if the model load fails", async () => {
    mount.mockRejectedValueOnce(new Error("Failed to load model"));
    render(<Tour />);
    click(/Khám phá 3D/);
    await screen.findByText(/Không tải được 3D/);
    expect(screen.getByText("4.500.000 ₫")).toBeVisible();
    click(/Thử lại 3D/);
    await waitFor(() => expect(screen.getByText(/Kéo hoặc dùng phím/)).toBeVisible());
    expect(screen.getByRole("button", { name: /Đến công viên/ })).toBeVisible();
  });

  it("opens a place from the map and preserves choices on return", () => {
    render(<Tour />);
    click(/02.*Công viên/);
    click(/Chưa góp/);
    click(/Bản đồ/);
    click(/04.*Bến xe/);
    expect(screen.getByText(/còn thiếu 1.000.000 ₫/i)).toBeVisible();
  });
});
