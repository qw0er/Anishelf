// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from "vitest";
import {
	calculateTotalPages,
	PaginationControls,
} from "../../../src/shared/components/ui/pagination-controls.js";
import "../../../src/shared/i18n.js";
import {
	cleanup,
	fireEvent,
	render,
	screen,
} from "../../support/query-test-utils.js";

afterEach(cleanup);

test("calculateTotalPages computes page counts and rejects invalid inputs", () => {
	expect(calculateTotalPages(undefined, 20)).toBeUndefined();
	expect(calculateTotalPages(-1, 20)).toBeUndefined();
	expect(calculateTotalPages(Number.NaN, 20)).toBeUndefined();
	expect(calculateTotalPages(10, 0)).toBeUndefined();
	expect(calculateTotalPages(10, -5)).toBeUndefined();
	expect(calculateTotalPages(10, Number.NaN)).toBeUndefined();
	expect(calculateTotalPages(0, 20)).toBe(1);
	expect(calculateTotalPages(1, 20)).toBe(1);
	expect(calculateTotalPages(20, 20)).toBe(1);
	expect(calculateTotalPages(21, 20)).toBe(2);
});

test("omitting totalPages falls back to Previous / Page N / Next without jump controls", () => {
	const onPage = vi.fn();
	render(
		<PaginationControls
			page={2}
			fetching={false}
			hasNextPage
			onPage={onPage}
			label="History"
		/>,
	);
	expect(screen.getByText("Page 2")).toBeTruthy();
	expect(screen.queryByLabelText("Go to page")).toBeNull();
	expect(screen.queryByRole("button", { name: "Go" })).toBeNull();
	fireEvent.click(screen.getByRole("button", { name: "Previous" }));
	fireEvent.click(screen.getByRole("button", { name: "Next" }));
	expect(onPage).toHaveBeenNthCalledWith(1, 1);
	expect(onPage).toHaveBeenNthCalledWith(2, 3);
});

test("single known page displays total pages and hides jump controls", () => {
	const onPage = vi.fn();
	render(
		<PaginationControls
			page={1}
			totalPages={1}
			fetching={false}
			hasNextPage={false}
			onPage={onPage}
			label="Library"
		/>,
	);
	expect(screen.getByText("Page 1 / 1")).toBeTruthy();
	expect(screen.queryByLabelText("Go to page")).toBeNull();
	expect(
		(screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement)
			.disabled,
	).toBe(true);
	expect(
		(screen.getByRole("button", { name: "Next" }) as HTMLButtonElement)
			.disabled,
	).toBe(true);
});

test("multi-page controls display total pages, clamp bounds, ignore invalid input and respect fetching", () => {
	const onPage = vi.fn();
	const { rerender } = render(
		<PaginationControls
			page={2}
			totalPages={10}
			fetching={false}
			hasNextPage
			onPage={onPage}
			label="Library"
		/>,
	);
	expect(screen.getByText("Page 2 / 10")).toBeTruthy();
	const input = screen.getByLabelText("Go to page") as HTMLInputElement;
	const go = screen.getByRole("button", { name: "Go" }) as HTMLButtonElement;

	fireEvent.change(input, { target: { value: "7" } });
	fireEvent.click(go);
	expect(onPage).toHaveBeenLastCalledWith(7);

	fireEvent.change(input, { target: { value: "99" } });
	fireEvent.click(go);
	expect(onPage).toHaveBeenLastCalledWith(10);
	expect(input.value).toBe("10");

	fireEvent.change(input, { target: { value: "0" } });
	fireEvent.click(go);
	expect(onPage).toHaveBeenLastCalledWith(1);
	expect(input.value).toBe("1");

	onPage.mockClear();
	for (const invalid of ["", "2.5"]) {
		fireEvent.change(input, { target: { value: invalid } });
		fireEvent.click(go);
		expect(onPage).not.toHaveBeenCalled();
		expect(input.value).toBe("2");
	}

	fireEvent.change(input, { target: { value: "2" } });
	fireEvent.click(go);
	expect(onPage).not.toHaveBeenCalled();

	rerender(
		<PaginationControls
			page={2}
			totalPages={10}
			fetching
			hasNextPage
			onPage={onPage}
			label="Library"
		/>,
	);
	expect(
		(screen.getByRole("button", { name: "Previous" }) as HTMLButtonElement)
			.disabled,
	).toBe(true);
	expect(
		(screen.getByRole("button", { name: "Next" }) as HTMLButtonElement)
			.disabled,
	).toBe(true);
	expect(input.disabled).toBe(true);
	expect(go.disabled).toBe(true);
});

test("out-of-range page exposes jump controls to return within bounds", () => {
	const onPage = vi.fn();
	render(
		<PaginationControls
			page={4}
			totalPages={2}
			fetching={false}
			hasNextPage={false}
			onPage={onPage}
			label="Library"
		/>,
	);
	expect(screen.getByText("Page 4 / 2")).toBeTruthy();
	const input = screen.getByLabelText("Go to page") as HTMLInputElement;
	fireEvent.change(input, { target: { value: "1" } });
	fireEvent.click(screen.getByRole("button", { name: "Go" }));
	expect(onPage).toHaveBeenCalledWith(1);
});
