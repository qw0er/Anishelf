import { Type } from "typebox";
import { EpochMsSchema } from "./common.ts";

export const BuildInfoSchema = Type.Object({
	version: Type.String(),
	commit: Type.Union([Type.String(), Type.Null()]),
	channel: Type.Union([
		Type.Literal("stable"),
		Type.Literal("prerelease"),
		Type.Literal("testing"),
		Type.Literal("development"),
	]),
	builtAt: Type.Union([EpochMsSchema, Type.Null()]),
});
export const UpdateCheckSchema = Type.Object({
	status: Type.Union([
		Type.Literal("available"),
		Type.Literal("current"),
		Type.Literal("ahead"),
		Type.Literal("uncomparable"),
		Type.Literal("no-release"),
	]),
	checkedAt: EpochMsSchema,
	latest: Type.Union([
		Type.Object({ version: Type.String(), url: Type.String() }),
		Type.Null(),
	]),
});
