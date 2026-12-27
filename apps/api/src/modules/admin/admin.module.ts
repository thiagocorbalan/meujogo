import { Module } from "@nestjs/common"
import { PingController } from "./presentation/ping.controller.js"

@Module({ controllers: [PingController] })
export class AdminModule {}
